'use client';

import { loadProfile, recordGame } from '@/lib/profile';
import type { GameId } from '@/lib/profile';
import { pushSoon } from '@/lib/cloud';
import { trackOnce, trackStart, usageGame } from '@/lib/analytics';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import Game from './Game';
import AyoOnline from './AyoOnline';
import TicTacToeOnline from './TicTacToeOnline';
import SnakesOnline from './SnakesOnline';
import DraughtsOnline from './DraughtsOnline';
import WhotOnline from './WhotOnline';
import LudoOnline from './LudoOnline';
import { ludo } from '@lagos/engine';
import { onlineHome } from '@/lib/paths';
import { GuestLimitScreen, LimitNotice, LobbyScreen, NewHostScreen, RoomProblem } from './screens/Online';
import { guestBlocked, noteOnlineFinish } from '@/lib/limits';
import { forgetRoom, loadName, saveName, useRoom } from '@/lib/online';
import type { GameKind } from '@/lib/online';
import type { SeatConfig } from '@/lib/session';

const hasSeat = (code: string): boolean => { try { return window.localStorage.getItem(`lagos-tycoon:room:${code}`) !== null; } catch { return false; } };

function Connecting({ code }: { code: string }) {
  return (
    <main className="screen dark" style={{ justifyContent: 'center', textAlign: 'center' }} aria-busy="true">
      <h1>Joining room {code}…</h1>
      <p>Hang on while we connect.</p>
    </main>
  );
}

/** The room, plus a notice (over any game) when the game just finished used up the day's free online games. */
function Connected({ code, name, create, listed, game: kind }: { code: string; name: string; create: boolean; listed: boolean; game: GameKind }) {
  const [color] = useState(() => loadProfile().color); // my token colour; the room gives the next free one if it is taken
  const room = useRoom(code, name, { create, listed, color, game: kind });
  // Anonymous usage (docs/analytics.md): which game, never the room's code, and once per room per tab.
  const usage = usageGame(kind);
  const joined = room.me !== null;
  useEffect(() => { if (joined && usage) trackOnce(`room:${code}`, { name: create ? 'room_create' : 'room_join', game: usage }); }, [joined]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Played code={code} kind={kind} room={room} />
      {room.limitHit && <LimitNotice limit={room.limitHit} onDismiss={room.dismissLimit} />}
    </>
  );
}

/** How the game on the table ended for this player: null while it is being played, or if they have no seat in it. */
function onlineResult(room: ReturnType<typeof useRoom>, me: number | null): { game: GameId; won: boolean } | null {
  const seatOf = (seats: { id: number }[]) => seats.findIndex((s) => s.id === me);
  const two = (game: GameId, r: { g: { winner: number | null; draw: boolean }; seats: { id: number }[] } | null) =>
    r && seatOf(r.seats) >= 0 && (r.g.winner !== null || r.g.draw) ? { game, won: r.g.winner === seatOf(r.seats) } : null;
  const { ludo: lu, snakes: sn, whot: wh } = room;
  if (lu && seatOf(lu.seats) >= 0) return lu.g.winner === null ? null : { game: 'ludo', won: lu.g.hands.findIndex((h) => h.includes(lu.g.winner!)) === seatOf(lu.seats) };
  if (sn && seatOf(sn.seats) >= 0) return sn.g.winner === null ? null : { game: 'snakes', won: sn.g.winner === seatOf(sn.seats) };
  if (wh && seatOf(wh.seats) >= 0) return wh.v.winner === null ? null : { game: 'whot', won: wh.v.winner === seatOf(wh.seats) };
  return two('draughts', room.draughts) ?? two('ayo', room.ayo) ?? two('tictactoe', room.tictactoe);
}

function Played({ code, kind, room }: { code: string; kind: GameKind; room: ReturnType<typeof useRoom> }) {
  const router = useRouter();
  const { game, me, lobby } = room;

  // Keep these stable: Game re-syncs whenever they change.
  const seats = useMemo<SeatConfig[] | null>(() => game?.seats.map((s) => ({ name: s.name, color: s.color, bot: s.bot ? 'balanced' : null })) ?? null, [game?.seats]);
  const connected = useMemo(() => game?.seats.map((s) => s.connected), [game?.seats]);
  // Hold times arrive as "ms left"; count down from when they arrived so a wrong phone clock does not matter.
  const holdUntil = useMemo(() => game?.seats.map((s) => (s.holdLeft === null ? null : Date.now() + s.holdLeft)), [game?.seats]);

  // Anonymous usage (docs/analytics.md): a game starting online, noted once the room has begun.
  const joined = me !== null;
  const started = lobby?.started === true;
  const usage = usageGame(kind);
  useEffect(() => { if (joined && started && usage) trackStart(usage, { vs: 'online', players: lobby?.members.length }); }, [started, joined]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each game is recorded as it ends, under its own id, so that rematches count too. Leaving uses the same id: no double count.
  const recordKey = room.gameId ? `room:${code}:${room.gameId}` : `room:${code}`;
  const result = onlineResult(room, me);
  useEffect(() => {
    if (!room.gameId || !result) return;
    if (recordGame(recordKey, result.won, result.game)) { pushSoon(); noteOnlineFinish(); }
  }, [room.gameId, result?.game, result?.won]); // eslint-disable-line react-hooks/exhaustive-deps

  if (room.fatal) return <RoomProblem error={room.fatal} code={code} game={kind} />;
  if (room.hostNotice !== null) return <NewHostScreen onClose={room.dismissHost} />;

  if (room.ludo && me !== null && room.ludo.seats.some((s) => s.id === me)) {
    const leave = () => { if (recordGame(recordKey, room.ludo!.g.winner !== null && room.ludo!.g.hands.indexOf(ludo.handOf(room.ludo!.g, room.ludo!.g.winner!)) === room.ludo!.seats.findIndex((s) => s.id === me), 'ludo')) { pushSoon(); noteOnlineFinish(); } if (room.ludo!.g.winner === null) room.resign(); forgetRoom(code); router.push(onlineHome('ludo')); };
    return <LudoOnline room={room.ludo} me={me} problem={room.problem} onRoll={room.ludoRoll} onMove={room.ludoMove} onSum={room.ludoSum} onRematch={room.ludoRematch} onLeave={leave} />;
  }
  if (room.draughts && me !== null && room.draughts.seats.some((s) => s.id === me)) {
    const d = room.draughts;
    const finished = d.g.winner !== null || d.g.draw;
    // A finished game counts for whoever won it; giving one up counts as a loss.
    const leave = (won: boolean) => { if (recordGame(recordKey, won, 'draughts')) { pushSoon(); noteOnlineFinish(); } if (!finished) room.resign(); forgetRoom(code); router.push(onlineHome('draughts')); };
    const iWon = d.g.winner !== null && d.seats[d.g.winner]?.id === me;
    return <DraughtsOnline room={d} me={me} problem={room.problem} onMove={room.draughtsMove} onRematch={room.draughtsRematch} onTakeBack={room.takeBack} onBot={room.letBot} onResign={() => leave(false)} onLeave={() => leave(iWon)} />;
  }
  if (room.ayo && me !== null && room.ayo.seats.some((s) => s.id === me)) {
    const a = room.ayo;
    const finished = a.g.winner !== null || a.g.draw;
    // A finished game counts for whoever won it; giving one up counts as a loss.
    const leave = (won: boolean) => { if (recordGame(recordKey, won, 'ayo')) { pushSoon(); noteOnlineFinish(); } if (!finished) room.resign(); forgetRoom(code); router.push(onlineHome('ayo')); };
    const iWon = a.g.winner !== null && a.seats[a.g.winner]?.id === me;
    return <AyoOnline room={a} me={me} problem={room.problem} onMove={room.ayoMove} onRematch={room.ayoRematch} onTakeBack={room.takeBack} onBot={room.letBot} onResign={() => leave(false)} onLeave={() => leave(iWon)} />;
  }
  if (room.tictactoe && me !== null && room.tictactoe.seats.some((s) => s.id === me)) {
    const a = room.tictactoe;
    const finished = a.g.winner !== null || a.g.draw;
    // A finished game counts for whoever won it; giving one up counts as a loss.
    const leave = (won: boolean) => { if (recordGame(recordKey, won, 'tictactoe')) { pushSoon(); noteOnlineFinish(); } if (!finished) room.resign(); forgetRoom(code); router.push(onlineHome('tictactoe')); };
    const iWon = a.g.winner !== null && a.seats[a.g.winner]?.id === me;
    return <TicTacToeOnline room={a} me={me} problem={room.problem} onMove={room.tictactoeMove} onRematch={room.tictactoeRematch} onTakeBack={room.takeBack} onBot={room.letBot} onResign={() => leave(false)} onLeave={() => leave(iWon)} />;
  }
  if (room.snakes && me !== null && room.snakes.seats.some((s) => s.id === me)) {
    const sn = room.snakes;
    const finished = sn.g.winner !== null;
    // A finished game counts for whoever won it; giving one up counts as a loss.
    const leave = (won: boolean) => { if (recordGame(recordKey, won, 'snakes')) { pushSoon(); noteOnlineFinish(); } if (!finished) room.resign(); forgetRoom(code); router.push(onlineHome('snakes')); };
    const iWon = sn.g.winner !== null && sn.seats[sn.g.winner]?.id === me;
    return <SnakesOnline room={sn} me={me} problem={room.problem} onRoll={room.snakesRoll} onRematch={room.snakesRematch} onBot={room.letBot} onResign={() => leave(false)} onLeave={() => leave(iWon)} />;
  }
  if (room.whot && me !== null && room.whot.seats.some((s) => s.id === me)) {
    const w = room.whot;
    const finished = w.v.winner !== null;
    // A finished game counts for whoever won it; giving one up counts as a loss.
    const leave = (won: boolean) => { if (recordGame(recordKey, won, 'whot')) { pushSoon(); noteOnlineFinish(); } if (!finished) room.resign(); forgetRoom(code); router.push(onlineHome('whot')); };
    // In Finish order the first player to go out has won, even while the others play on.
    const winSeat = w.v.winner ?? w.v.placed?.[0] ?? null;
    const iWon = winSeat !== null && w.seats[winSeat]?.id === me;
    return <WhotOnline room={w} me={me} problem={room.problem} onPlay={room.whotPlay} onDraw={room.whotDraw} onRematch={room.whotRematch} onTakeBack={room.takeBack} onBot={room.letBot} onResign={() => leave(false)} onLeave={() => leave(iWon)} />;
  }
  const viewer = game ? game.seats.findIndex((s) => s.id === me) : -1;
  if (game && seats && viewer >= 0) {
    return <Game remote={{ state: game.state, seats, viewer, send: room.act, connected, problem: room.problem, holdUntil, isHost: game.seats[viewer]!.id === game.hostId, onBot: (seat) => room.letBot(game.seats[seat]!.id), onBack: room.takeBack, chat: room.chat, me: room.me, onChat: room.sendChat, gameId: recordKey, onResign: () => { if (recordGame(recordKey, false)) { pushSoon(); noteOnlineFinish(); } room.resign(); forgetRoom(code); router.push('/online'); } }} />;
  }
  if (lobby && me !== null) {
    return <LobbyScreen lobby={lobby} me={me} reconnecting={room.link === 'reconnecting'} problem={room.problem}
      onReady={room.setReady} onStart={room.start} onWhotRules={room.setWhotRules} onDraughtsMode={room.setDraughtsMode} onDraughtsRules={room.setDraughtsRules} onTicTacToeMode={room.setTicTacToeMode} onSetup={room.setSetup}
      onLeave={() => { room.leave(); forgetRoom(code); router.push(onlineHome(room.lobby?.game ?? kind)); }} />;
  }
  return <Connecting code={code} />;
}

export default function RoomView({ code, create, listed = false, game = 'monopoly' }: { code: string; create: boolean; listed?: boolean; game?: GameKind }) {
  const [name, setName] = useState<string | null>(null); // null = still reading it from this phone
  const [typed, setTyped] = useState('');
  useEffect(() => { setName(loadName().trim()); }, []);

  if (name === null) return <main className="screen dark" aria-busy="true" />;
  if (!name) {
    return (
      <main className="screen light" style={{ paddingTop: 44 }}>
        <h1>What should we call you?</h1>
        <p>Other players see this name in room {code}.</p>
        <label className="card">
          <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>Your name</span>
          <input className="name-input" style={{ width: '100%' }} value={typed} maxLength={14} placeholder="Tunde" autoFocus onChange={(e) => setTyped(e.target.value)} />
        </label>
        <button className="btn orange spacer" disabled={!typed.trim()} onClick={() => { saveName(typed.trim()); setName(typed.trim()); }}>Continue</button>
      </main>
    );
  }
  // A guest who has used the day's online games can still come back to a room they are already in, but cannot take a new seat.
  if (!hasSeat(code) && guestBlocked()) return <GuestLimitScreen game={game} />;
  return <Connected code={code} name={name} create={create} listed={listed} game={game} />;
}
