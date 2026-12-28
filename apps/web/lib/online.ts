'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { freshAuth, loadAuth } from './auth';
import { isLocalServer, lanTicket } from './lan-ticket';
import { loadSettings } from './settings';
import { restoreLog } from '@lagos/engine';
import type { ayo, tictactoe, draughts, ludo, snakes, whot } from '@lagos/engine';
import type { Action, ChatMsg, ClientMsg, GameOptions, GameState, LimitInfo, LobbySetup, PublicLobby, PublicRoom, RoomSeat, ServerMsg } from '@lagos/engine';
import { roomErrorText } from './errors';
import { useT } from './use-t';
import { appOrigin } from './native';

export { roomsUrl } from './rooms-url'; // where the rooms server lives; its own file so analytics can use it without importing this one
import { appCloudUrl, roomsHttp, roomsUrl } from './rooms-url';

// No 0/O or 1/I, so a code read aloud or typed from a screen is hard to get wrong.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export function makeCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Upper-case and strip anything that cannot be in a code. */
export const cleanCode = (raw: string): string => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
export const isCode = (s: string): boolean => /^[A-Z0-9]{6}$/.test(s);

/** The code in a scanned QR payload: our join link, or a bare code. */
export function codeFromScan(text: string): string | null {
  try { const c = cleanCode(new URL(text).searchParams.get('code') ?? ''); if (isCode(c)) return c; } catch { /* not a URL */ }
  const c = cleanCode(text);
  return isCode(c) && c.length === text.trim().length ? c : null;
}

export { roomsHttp } from './rooms-url';

/** Open public rooms, or an empty list if the server cannot be reached. */
export async function fetchPublicRooms(signal?: AbortSignal): Promise<PublicRoom[]> {
  try {
    const res = await fetch(`${roomsHttp()}/rooms`, { signal, cache: 'no-store' });
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms?: PublicRoom[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch { return []; }
}

/** The invite link for a room. It names the game, so the join screen and the share message can say which game it is. */
export const joinLink = (code: string, game: GameKind = 'monopoly'): string => `${(appCloudUrl() && process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '')) || appOrigin()}/join?code=${code}&game=${game}`;

export const GAME_KINDS: readonly GameKind[] = ['monopoly', 'ludo', 'draughts', 'whot', 'ayo', 'snakes', 'tictactoe'];
/** The game named in a link's `game` parameter, or null when it is missing or not one of ours. */
export const gameFromParam = (raw: string | null | undefined): GameKind | null => GAME_KINDS.find((g) => g === raw) ?? null;
/** The text key for a game's name, in the player's language. */
export const GAME_NAME_KEY = { monopoly: 'online.gameMonopoly', ludo: 'online.gameLudo', draughts: 'online.gameDraughts', whot: 'online.gameWhot', ayo: 'online.gameAyo', snakes: 'online.gameSnakes', tictactoe: 'online.gameTictactoe' } as const satisfies Record<GameKind, string>;

const tokenKey = (code: string) => `lagos-tycoon:room:${code}`;

export { loadName, saveName } from './profile'; // the player name now lives with the profile
const loadToken = (code: string): string | undefined => { try { return window.localStorage.getItem(tokenKey(code)) ?? undefined; } catch { return undefined; } };
const saveToken = (code: string, t: string): void => { try { window.localStorage.setItem(tokenKey(code), t); } catch { /* ignore */ } };
export const forgetRoom = (code: string): void => { try { window.localStorage.removeItem(tokenKey(code)); } catch { /* ignore */ } };

export type RoomError = Extract<ServerMsg, { t: 'error' }>;
export interface RoomGame { state: GameState; seats: RoomSeat[]; hostId: number | null }
export interface RoomLudo { g: ludo.Ludo; seats: RoomSeat[]; hostId: number | null; rematch: number[] }
/** `seats[0]` plays Green (side 0, moves first) and `seats[1]` Gold. */
export interface RoomDraughts { g: draughts.Draughts; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked to play again. */ rematch: number[] }
/** `seats[0]` plays side 0 (moves first) and `seats[1]` side 1. */
/** `seats[i]` plays counter `i`. */
export interface RoomSnakes { g: snakes.Snakes; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked to play again. */ rematch: number[] }
export interface RoomAyo { g: ayo.Ayo; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked to play again. */ rematch: number[] }
/** Your own view of a Whot! game: your cards and the counts of everyone else's. `seats[i]` holds seat `i`. */
export interface RoomWhot { v: whot.WhotView; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked to play again. */ rematch: number[] }
export type GameKind = 'monopoly' | 'ludo' | 'draughts' | 'whot' | 'ayo' | 'snakes' | 'tictactoe';
export interface RoomTicTacToe { g: tictactoe.TicTacToe; seats: RoomSeat[]; hostId: number | null; rematch: number[] }
export type Link = 'connecting' | 'open' | 'reconnecting';

export interface RoomApi {
  link: Link;
  /** My member id once the room has welcomed me. */
  me: number | null;
  lobby: PublicLobby | null;
  game: RoomGame | null;
  /** The Ludo game, in a Ludo room (otherwise null). */
  ludo: RoomLudo | null;
  ludoRoll: () => void;
  ludoRematch: () => void;
  /** Names the game now on the table; null until the room says. */
  gameId: string | null;
  /** Ludo: use one die on one piece. */
  ludoMove: (step: { seat: number; piece: number; die: number }) => void;
  /** Ludo (Naija): move a piece by both dice at once. */
  ludoSum: (p: { seat: number; piece: number }) => void;
  /** The Draughts game, in a Draughts room (otherwise null). */
  draughts: RoomDraughts | null;
  /** Draughts: take one step with the piece on `from` (a slide, or one jump). */
  draughtsMove: (step: { from: number; to: number }) => void;
  /** Draughts: ask to play again; the room starts it once everyone has asked. */
  draughtsRematch: () => void;
  /** The Ayò game, in an Ayò room (otherwise null). */
  ayo: RoomAyo | null;
  tictactoe: RoomTicTacToe | null;
  tictactoeMove: (cell: number) => void;
  tictactoeRematch: () => void;
  setTicTacToeMode: (mode: tictactoe.Mode) => void;
  /** The Snakes and Ladders game, in a Snakes room (otherwise null). */
  snakes: RoomSnakes | null;
  /** Snakes and Ladders: roll the die. */
  snakesRoll: () => void;
  snakesRematch: () => void;
  /** Ayò: sow a house. */
  ayoMove: (pit: number) => void;
  ayoRematch: () => void;
  /** The Whot! game, in a Whot! room (otherwise null). */
  whot: RoomWhot | null;
  /** Whot!: play a card (a Whot card says which shape comes next). */
  whotPlay: (card: number, want?: whot.Shape) => void;
  /** Whot!: pick from the market, which ends the turn. */
  whotDraw: () => void;
  /** Whot!: ask to play again; the room starts it once everyone has asked. */
  whotRematch: () => void;
  /** Set when hosting moved to me; clear it with dismissHost. */
  hostNotice: string | null;
  /** Set when the game that just finished was my last free online game today; clear it with dismissLimit. Never interrupts the game on screen. */
  limitHit: LimitInfo | null;
  /** A reason the room will not let me in. Final: no more retries. */
  fatal: RoomError | null;
  /** The latest non-final problem (not your turn, not everyone ready). */
  problem: string | null;
  setReady: (ready: boolean) => void;
  start: (options?: GameOptions, mode?: ludo.Mode) => void;
  /** Host, Whot! rooms: set the house rules for the game, visible to everyone in the lobby. */
  setWhotRules: (rules: whot.WhotRules) => void;
  /** Host, Draughts rooms: pick the mode. */
  setDraughtsMode: (mode: draughts.Mode) => void;
  /** Host, Draughts rooms: switch the local rules of classic mode. */
  setDraughtsRules: (rules: NonNullable<PublicLobby['draughtsRules']>) => void;
  setSetup: (setup: LobbySetup) => void;
  leave: () => void;
  act: (action: Action) => void;
  /** Host only: let a bot play an offline player's seat now. */
  letBot: (id: number) => void;
  resign: () => void;
  takeBack: () => void;
  /** Recent table talk, oldest first. */
  chat: ChatMsg[];
  sendChat: (q: number) => void;
  dismissHost: () => void;
  dismissLimit: () => void;
}

const FATAL = new Set<RoomError['code']>(['full', 'started', 'not_found', 'limit', 'sign_in']);

/**
 * Keep one WebSocket to a room. Rejoins with the saved token after a drop, so a phone that loses signal keeps its seat.
 * `create` is only true for the player who made the room.
 */
export function useRoom(code: string, name: string, opts: { create?: boolean; listed?: boolean; color?: string; game?: GameKind } = {}): RoomApi {
  const [link, setLink] = useState<Link>('connecting');
  const [me, setMe] = useState<number | null>(null);
  const [lobby, setLobby] = useState<PublicLobby | null>(null);
  const [game, setGame] = useState<RoomGame | null>(null);
  const [ludoGame, setLudoGame] = useState<RoomLudo | null>(null);
  const [draughtsGame, setDraughtsGame] = useState<RoomDraughts | null>(null);
  const [whotGame, setWhotGame] = useState<RoomWhot | null>(null);
  const [ayoGame, setAyoGame] = useState<RoomAyo | null>(null);
  const [gameId, setGameId] = useState<string | null>(null);
  const [tttGame, setTttGame] = useState<RoomTicTacToe | null>(null);
  const [snakesGame, setSnakesGame] = useState<RoomSnakes | null>(null);
  const [hostNotice, setHostNotice] = useState<string | null>(null);
  const [limitHit, setLimitHit] = useState<LimitInfo | null>(null);
  const [fatal, setFatal] = useState<RoomError | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const t = useT();
  // The effect below opens one socket per room; it reads these through refs so it does not reconnect when they change.
  const tRef = useRef(t); tRef.current = t;
  const lobbyRef = useRef<PublicLobby | null>(null); lobbyRef.current = lobby;
  const runningRef = useRef(false); runningRef.current = game !== null || ludoGame !== null || draughtsGame !== null || whotGame !== null || ayoGame !== null || tttGame !== null || snakesGame !== null;
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const meRef = useRef<number | null>(null);
  const create = useRef(opts.create === true);
  const color = useRef(opts.color);

  useEffect(() => {
    let closed = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop = false; // a final error: do not reconnect

    const open = () => {
      const ws = new WebSocket(`${roomsUrl()}/room/${code}`);
      wsRef.current = ws;
      ws.onopen = () => {
        retry = 0;
        // Signed in: the room needs the token to count finished games. Guests say hello at once, as before.
        const sayHello = (auth?: string) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const hello: ClientMsg = { t: 'hello', name, color: color.current, token: loadToken(code), create: create.current, public: opts.listed === true, ...(opts.game === 'ludo' || opts.game === 'draughts' || opts.game === 'whot' || opts.game === 'ayo' || opts.game === 'snakes' || opts.game === 'tictactoe' ? { game: opts.game } : {}), saver: loadSettings().dataSaver, ...(auth ? { auth } : {}) };
          ws.send(JSON.stringify(hello));
        };
        if (isLocalServer(roomsUrl())) sayHello(lanTicket()); // a laptop host: no accounts, a ticket tells players apart
        else if (!loadAuth()) sayHello();
        else void freshAuth().then((a) => sayHello(a?.accessToken), () => sayHello());
      };
      ws.onmessage = (ev) => {
        let m: ServerMsg;
        try { m = JSON.parse(String(ev.data)) as ServerMsg; } catch { return; }
        switch (m.t) {
          case 'welcome': saveToken(code, m.token); meRef.current = m.id; create.current = false; setMe(m.id); setLink('open'); break;
          case 'lobby':
            setLobby(m.lobby); setProblem(null);
            // The room was reopened after a finished game: leave the result screen for the lobby.
            if (!m.lobby.started) { setGame(null); setLudoGame(null); setDraughtsGame(null); setWhotGame(null); setAyoGame(null); setTttGame(null); setGameId(null); setSnakesGame(null); setChat([]); }
            break;
          case 'state':
            // Data saver: the room sent only the newest log lines, so the older ones come from what this phone already has.
            setGame((g) => ({ state: m.logFrom === undefined ? m.state : { ...m.state, log: restoreLog(g?.state.log, m.state.log, m.logFrom) }, seats: m.seats, hostId: m.hostId }));
            setProblem(null); break;
          case 'lstate': setLudoGame({ g: m.g, seats: m.seats, hostId: m.hostId, rematch: m.rematch ?? [] }); setProblem(null); break;
          case 'dstate': setDraughtsGame({ g: m.g, seats: m.seats, hostId: m.hostId, rematch: m.rematch ?? [] }); setProblem(null); break;
          case 'wstate': setWhotGame({ v: m.v, seats: m.seats, hostId: m.hostId, rematch: m.rematch ?? [] }); setProblem(null); break;
          case 'sstate': setSnakesGame({ g: m.g, seats: m.seats, hostId: m.hostId, rematch: m.rematch ?? [] }); setProblem(null); break;
          case 'gid': setGameId(m.id); break;
          case 'xstate': setTttGame({ g: m.g, seats: m.seats, hostId: m.hostId, rematch: m.rematch ?? [] }); setProblem(null); break;
          case 'astate': setAyoGame({ g: m.g, seats: m.seats, hostId: m.hostId, rematch: m.rematch ?? [] }); setProblem(null); break;
          case 'chats': setChat(m.list); break;
          case 'chat': setChat((c) => [...c, m.msg].slice(-30)); break;
          case 'host': if (m.id === meRef.current) setHostNotice(m.name); break;
          case 'limit': setLimitHit(m.limit); break;
          case 'error':
            // A closed door (full, started, not found) only ends things before we are in. Once welcomed, the same codes
            // are ordinary problems (for example a double tap on Start), and must not throw the player out of the room.
            if (FATAL.has(m.code) && meRef.current === null) { stop = true; setFatal(m); ws.close(); }
            else setProblem(roomErrorText(tRef.current, m.code, { waiting: lobbyRef.current?.members.find((x) => !x.ready)?.name, gameRunning: runningRef.current }));
            break;
        }
      };
      ws.onclose = () => {
        if (closed || stop) return;
        setLink('reconnecting');
        retry += 1;
        timer = setTimeout(open, Math.min(8000, 500 * 2 ** retry));
      };
    };
    open();
    return () => { closed = true; if (timer) clearTimeout(timer); wsRef.current?.close(); };
  }, [code, name]);

  const send = useCallback((m: ClientMsg) => { const ws = wsRef.current; if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); }, []);
  return {
    link, me, lobby, game, ludo: ludoGame, ludoRoll: () => send({ t: 'lroll' }), ludoMove: (step) => send({ t: 'lmove', ...step }), ludoSum: (p) => send({ t: 'lsum', ...p }), draughts: draughtsGame, draughtsMove: (step) => send({ t: 'dmove', ...step }), draughtsRematch: () => send({ t: 'rematch' }), snakes: snakesGame, snakesRoll: () => send({ t: 'sroll' }), snakesRematch: () => send({ t: 'rematch' }), ayo: ayoGame, ayoMove: (pit) => send({ t: 'amove', pit }), ayoRematch: () => send({ t: 'rematch' }), ludoRematch: () => send({ t: 'rematch' }), gameId, tictactoe: tttGame, tictactoeMove: (cell) => send({ t: 'xmove', cell }), tictactoeRematch: () => send({ t: 'rematch' }), setTicTacToeMode: (mode) => send({ t: 'xmode', mode }), whot: whotGame, whotPlay: (card, want) => send({ t: 'wplay', card, ...(want ? { want } : {}) }), whotDraw: () => send({ t: 'wdraw' }), whotRematch: () => send({ t: 'rematch' }), hostNotice, limitHit, fatal, problem,
    setReady: (ready) => send({ t: 'ready', ready }),
    start: (options, mode) => send({ t: 'start', options, ...(mode ? { mode } : {}) }),
    setWhotRules: (rules) => send({ t: 'wrules', rules }),
    setDraughtsMode: (mode) => send({ t: 'dmode', mode }),
    setDraughtsRules: (rules) => send({ t: 'drules', rules }),
    setSetup: (setup) => send({ t: 'setup', setup }),
    leave: () => send({ t: 'leave' }),
    act: (action) => send({ t: 'act', action }),
    letBot: (id) => send({ t: 'bot', id }),
    resign: () => send({ t: 'resign' }),
    takeBack: () => send({ t: 'back' }),
    chat,
    sendChat: (q) => send({ t: 'chat', q }),
    dismissHost: () => setHostNotice(null),
    dismissLimit: () => setLimitHit(null),
  };
}
