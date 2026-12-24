'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CARD_BY_ID, reduce, resign, timeoutAction, waitingFor } from '@lagos/engine';
import type { Action, BotLevel, ChatMsg, GameState, Trade } from '@lagos/engine';
import { Board } from './Board';
import type { DrawnCard, Mark } from './Board';
import { TokenBadge } from './TokenIcon';
import { Controls } from './Controls';
import { Dice } from './Dice';
import { EventCard } from './EventCard';
import { AuctionScreen, BuyScreen, GoSlowScreen, JailScreen, RaiseCashScreen, TaxScreen, TradeReviewScreen } from './screens/Decisions';
import { GameOverScreen } from './screens/GameOver';
import { ChatScreen } from './screens/Chat';
import { DeckScreen, LogScreen, PauseScreen } from './screens/Menu';
import { BuildScreen, DeedScreen, PortfolioScreen, PortfolioSplit } from './screens/Property';
import { TradeBuilder } from './TradeBuilder';
import { Alert } from './screens/ui';
import { translateLog } from '@/lib/log-i18n';
import { cardText, cardTitle } from '@/lib/card-i18n';
import { useT } from '@/lib/use-t';
import { OfflineNotice } from './screens/Online';
import { counterDraft, ownedBy } from '@/lib/trade';
import { stepBot } from '@/lib/bot-step';
import { naira } from '@/lib/geo';
import { clockText, useCountdown } from '@/lib/countdown';
import { detectEvent } from '@/lib/events';
import type { GameEvent } from '@/lib/events';
import { clearSession, loadSession, saveSession } from '@/lib/session';
import { recordGame } from '@/lib/profile';
import { pushSoon } from '@/lib/cloud';
import { noteOnlineFinish } from '@/lib/limits';
import type { Session, SeatConfig } from '@/lib/session';
import { buzz, motionAllowed } from '@/lib/settings';
import { useSettings } from '@/lib/use-settings';
import { useIsTablet } from '@/lib/use-tablet';
import { cueFor, playCue } from '@/lib/sound';
import type { Cue } from '@/lib/sound';
import { announceNew } from '@/lib/announce';
import { useWalk } from '@/lib/walk';

const BOT_DELAY = 850;
const BOT_OFFER_DELAY = 2500; // long enough to see the offer being considered, and to cancel it
const WATCH_MS = 3000; // how long a card drawn by someone else stays up
const SETTLE = 800; // let the dice land before a full screen covers the board

/** A screen the player opened themselves, as opposed to one the game is waiting on. */
type Panel = { kind: 'portfolio' } | { kind: 'deed'; square: number } | { kind: 'build'; group: string; square?: number } | { kind: 'trade'; draft: Trade | null; counter?: boolean };

const animates = (): boolean => motionAllowed();

/** Online play: the room owns the game. Moves go to the server and every new state comes back as props. */
export interface RemoteGame {
  state: GameState;
  seats: SeatConfig[];
  /** My seat. Only I get controls, and only on my turn. */
  viewer: number;
  send: (a: Action) => void;
  /** One flag per seat; false shows the player as offline. */
  connected?: boolean[];
  /** A problem the room reported, shown like a local error. */
  problem?: string | null;
  /** Per seat: when the seat hold runs out (ms epoch) for a player who is offline, else null. */
  holdUntil?: (number | null)[];
  isHost?: boolean;
  /** Resign from the online game and leave the room. */
  onResign?: () => void;
  /** A bot took my seat after missed turns; take it back. */
  onBack?: () => void;
  /** Table talk: recent messages, my member id, and how to say a quick reply. Without onChat there is no chat button. */
  chat?: ChatMsg[];
  me?: number | null;
  onChat?: (q: number) => void;
  /** Host: let a bot play this seat. */
  onBot?: (seat: number) => void;
  /** Names this game for the profile's record (the room code). */
  gameId?: string;
}

/** Counts down the current player's move; when it runs out the cautious default is played for them. */
function TurnClock({ state, seconds, send }: { state: GameState; seconds: number; send: (a: Action) => void }) {
  const left = useCountdown(seconds, `${state.turn}:${state.phase}:${state.log.length}`, true, () => {
    const a = timeoutAction(state);
    if (a) send(a);
  });
  return <p className={left <= 10 ? 'turn-clock low' : 'turn-clock'} role="timer" style={{ textAlign: 'center', margin: '4px 0', fontWeight: left <= 10 ? 700 : 400 }}>Your move: {clockText(left)}</p>;
}

export default function Game({ remote }: { remote?: RemoteGame } = {}) {
  const router = useRouter();
  const t = useT();
  const [prefs] = useSettings();
  const tablet = useIsTablet();
  const [menu, setMenu] = useState<null | 'pause' | 'log' | 'deck' | 'chat'>(null);
  const [seenChat, setSeenChat] = useState(0); // how many messages I have looked at
  const [session, setSession] = useState<Session | null | undefined>(undefined); // undefined = still loading
  const ref = useRef<Session | null>(null);
  const [rolls, setRolls] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [settling, setSettling] = useState(false);
  const [event, setEvent] = useState<GameEvent | null>(null);
  // A card drawn by someone else (a bot, or another player online) is shown to everyone for a few seconds, with nothing to tap.
  const [watch, setWatch] = useState<GameEvent | null>(null);
  const lastHuman = useRef<number | null>(null);
  // What the table looked like before the last move. While tokens walk or dice settle, log lines, cash and sounds stay on this
  // so the outcome (rent, cards, jail) only shows once the token is on its last tile.
  const held = useRef<GameState | null>(null);
  const deferred = useRef<{ prev: GameState | null; next: GameState; cue: Cue | null } | null>(null);
  // Tokens step tile by tile; screens, controls and bots wait until they arrive.
  const { positions, moves, walking, paused, release } = useWalk(session?.state);
  // A drawn card is turned over on the board: with the token parked on the card tile, or where it stopped if it did not move on.
  const aCard = event !== null && event.kind === 'card' ? event : watch !== null && watch.kind === 'card' ? watch : null;
  const cardEvent = aCard !== null && !settling && (!walking || paused) ? aCard : null;
  const mine = cardEvent !== null && cardEvent === event; // only the player who drew it has an Okay to press

  useEffect(() => { if (remote) return; const s = loadSession(); ref.current = s; setSession(s); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commit = useCallback((next: Session) => {
    const prev = ref.current;
    ref.current = next; setSession(next); if (!remote) saveSession(next);
    // The dice rattle at once; everything else is said and heard when the token has landed (see the effect below).
    const cue = prev ? cueFor(prev.state, next.state) : null;
    if (cue === 'roll') playCue(cue);
    const waiting = deferred.current;
    deferred.current = { prev: waiting ? waiting.prev : prev ? prev.state : null, next: next.state, cue: cue === 'roll' ? waiting?.cue ?? null : cue ?? waiting?.cue ?? null };
    // Cards, tax, GO, jail and the jackpot get a card of their own when a human is the one it happened to.
    const ev = prev ? detectEvent(prev.state, next.state) : null;
    if (ev && !next.seats[ev.seat]?.bot && (!remote || ev.seat === remote.viewer)) { setEvent(ev); setWatch(null); }
    else if (ev && ev.kind === 'card') { setWatch(ev); setEvent(null); }
  }, [remote]);

  const send = useCallback((a: Action) => {
    const cur = ref.current; if (!cur) return;
    if (remote) {
      remote.send(a);
      if (a.type === 'ROLL') buzz();
      if (a.type === 'PROPOSE_TRADE' || a.type === 'COUNTER_TRADE') setPanel(null);
      setToast(null);
      return;
    }
    try {
      commit({ ...cur, state: reduce(cur.state, a) });
      if (a.type === 'ROLL') { setRolls((r) => r + 1); setSettling(animates()); buzz(); }
      if (a.type === 'PROPOSE_TRADE' || a.type === 'COUNTER_TRADE') setPanel(null);
      setToast(null);
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'That move is not allowed.');
    }
  }, [commit, remote]);

  // Online: take each new state from the room. Dice animate whenever they change.
  useEffect(() => {
    if (!remote) return;
    const prev = ref.current;
    commit({ seats: remote.seats, state: remote.state });
    if (prev && prev.state.dice.join() !== remote.state.dice.join()) { setRolls((r) => r + 1); setSettling(animates()); }
  }, [remote?.state, remote?.seats]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (remote?.problem) setToast(remote.problem); }, [remote?.problem]);

  // Bots move one step at a time so the dice and tokens can animate.
  useEffect(() => {
    if (remote || !session || menu !== null || handoff !== null || event !== null || watch !== null || walking || session.state.phase === 'over') return;
    const seat = waitingFor(session.state);
    const level = session.seats[seat]?.bot;
    if (!level) return;
    const t = setTimeout(() => {
      const cur = ref.current; if (!cur) return;
      const step = stepBot(cur.state, seat, level);
      if (!step) return;
      commit({ ...cur, state: step.state });
      if (step.action.type === 'ROLL') setRolls((r) => r + 1);
    }, session.state.phase === 'trade' ? BOT_OFFER_DELAY : BOT_DELAY);
    return () => clearTimeout(t);
  }, [session, menu, handoff, event, watch, walking, commit]);

  // With two or more humans, hide the screen between turns so players don’t see each other’s moves.
  useEffect(() => {
    if (remote || !session || session.state.phase === 'over' || handoff !== null) return;
    if (event !== null || walking || session.seats.filter((s) => !s.bot).length < 2) return;
    const seat = waitingFor(session.state);
    if (!session.seats[seat]?.bot && lastHuman.current !== seat) setHandoff(seat);
  }, [session, handoff, event, walking]);

  // A token parked on a Chance / Community tile waits for its card to be read. With no card to read (a bot, or another player online), it moves on after a beat.
  useEffect(() => {
    if (!paused || cardEvent !== null || settling) return;
    const t = setTimeout(release, 900);
    return () => clearTimeout(t);
  }, [paused, cardEvent, settling, release]);

  // Onlookers get a few seconds to read it; then it goes and the token moves on.
  const onlooking = cardEvent !== null && !mine;
  useEffect(() => {
    if (!onlooking) return;
    // A card that sent the token onto another card square is followed by that card, shown once the token has arrived.
    const t = setTimeout(() => { setWatch((w) => (w && w.kind === 'card' && w.then ? w.then : null)); release(); }, WATCH_MS);
    return () => clearTimeout(t);
  }, [onlooking, release]);

  // Sounds and screen reader lines for the last move, once the dice have settled and the token has stopped.
  useEffect(() => {
    const d = deferred.current;
    if (!d || walking || settling) return;
    deferred.current = null;
    if (d.cue) playCue(d.cue);
    announceNew(d.prev, d.next);
  }, [session, walking, settling]);

  useEffect(() => {
    if (!settling) return;
    const t = setTimeout(() => setSettling(false), SETTLE);
    return () => clearTimeout(t);
  }, [settling, rolls]);

  // Panels belong to one player's own turn: close them when the turn passes or a decision takes over.
  const turn = session?.state.turn;
  const phase = session?.state.phase;
  useEffect(() => { setPanel(null); setToast(null); }, [turn]);
  useEffect(() => { if (phase && phase !== 'roll' && phase !== 'end') setPanel(null); }, [phase]);
  // A counter-offer being written belongs to the offer on the table: when that offer changes or ends, drop it.
  const pending = session?.state.trade;
  const tradeKey = pending ? `${pending.from}:${pending.to}:${pending.counters ?? 0}` : null;
  useEffect(() => { setPanel((p) => (p && p.kind === 'trade' && p.counter ? null : p)); }, [tradeKey]);

  // A finished game goes on the profile once. On one phone the first human seat is the profile owner; online it is my seat.
  const over = session?.state.phase === 'over' && session.state.winner !== null ? session : null;
  const viewer = remote?.viewer;
  useEffect(() => {
    if (!over) return;
    const me = viewer ?? over.seats.findIndex((x) => !x.bot);
    if (me < 0) return;
    const key = remote?.gameId ?? over.id ?? `local:${over.seats.map((x) => x.name).join(',')}:${over.state.round}:${over.state.log.length}`;
    if (recordGame(key, over.state.winner === me, 'tycoon')) { pushSoon(); if (remote) noteOnlineFinish(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over?.state.winner, viewer]);

  if (session === undefined) return <main className="screen dark" aria-busy="true" />;
  if (session === null && !remote) {
    return (
      <main className="screen dark" style={{ justifyContent: 'center' }}>
        <h1>No game in progress</h1>
        <p>Start a new game and it will be saved on this phone.</p>
        <Link href="/setup" className="btn orange">Set up a game</Link>
      </main>
    );
  }

  if (!session) return <main className="screen dark" aria-busy="true" />;
  const { state, seats } = session;
  const colors = seats.map((s) => s.color);
  const seat = waitingFor(state);
  const acting = state.players[seat]!;
  // "Away" = someone else is in control: a bot, or (online) any other player.
  const away = seats.map((x, i) => !!x.bot || (!!remote && i !== remote.viewer));
  const botActing = !!away[seat];
  // Outcomes wait for the last tile; the dice themselves show straight away.
  const busy = settling || walking;
  if (!busy || !held.current || held.current.players.length !== state.players.length) held.current = state;
  const shown = busy ? held.current : state;
  const lines = shown.log.slice(-3).reverse();
  const unreadChat = remote?.chat ? remote.chat.slice(seenChat).filter((m) => m.from !== remote.me).length : 0;

  const bots = seats.map((s) => !!s.bot);
  // Light up whatever is being traded or auctioned, so everyone can see where it is.
  const inPlay = state.trade ? [...state.trade.give.squares, ...state.trade.get.squares] : state.auction ? [state.auction.square] : [];
  const marks = Object.fromEntries(inPlay.map((i) => [i, 'focus' as Mark]));

  if (state.phase === 'over' && state.winner !== null) return <GameOverScreen state={state} colors={colors} bots={bots} />;

  if (handoff !== null) {
    const who = state.players[handoff]!;
    return (
      <main className="overlay">
        <div className="inner">
          <TokenBadge seat={handoff} color={colors[handoff]!} size={64} />
          <h1>Pass the phone to {who.name}</h1>
          <p>Tap when you have it.</p>
          <button className="btn orange" autoFocus onClick={() => { lastHuman.current = handoff; setHandoff(null); }}>I’m {who.name}</button>
        </div>
      </main>
    );
  }

  // On one phone: the person at the table leaves the game. If nobody is left to play, it ends here; otherwise the others carry on.
  const resignHere = () => {
    const humans = seats.flatMap((x, i) => (!x.bot && !state.players[i]!.bankrupt ? [i] : []));
    const who = !seats[seat]?.bot ? seat : humans[0];
    if (who === undefined) return;
    const next = resign(state, who);
    const rest = seats.some((x, i) => !x.bot && !next.players[i]!.bankrupt);
    if (!rest && next.phase !== 'over') {
      const key = session!.id ?? `local:${seats.map((x) => x.name).join(',')}:${state.round}:${state.log.length}`;
      if (recordGame(key, false, 'tycoon')) pushSoon();
      clearSession();
      router.push('/tycoon');
      return;
    }
    commit({ ...session!, state: next });
    setMenu(null); setPanel(null);
  };

  if (menu === 'pause') {
    const mine = !botActing && (state.phase === 'roll' || state.phase === 'end');
    return <PauseScreen state={state} seat={seat} canManage={mine}
      onResume={() => setMenu(null)} onLog={() => setMenu('log')} onDeck={() => setMenu('deck')}
      onManage={() => { setMenu(null); setPanel({ kind: 'portfolio' }); }}
      onLeave={() => router.push('/tycoon')}
      onResign={remote ? remote.onResign : resignHere} saved={!remote} />;
  }
  if (menu === 'chat' && remote?.onChat) {
    return <ChatScreen chat={remote.chat ?? []} me={remote.me ?? null} onSend={remote.onChat} onClose={() => { setSeenChat(remote.chat?.length ?? 0); setMenu(null); }} />;
  }
  if (menu === 'deck') return <DeckScreen state={state} onBack={() => setMenu('pause')} />;
  if (menu === 'log') return <LogScreen state={state} colors={colors} onBack={() => setMenu('pause')} />;

  // Full screens, once the dice have landed.
  if (!settling && !walking && !cardEvent) {
    if (event) {
      return <EventCard event={event} state={state} onClose={() => {
        setEvent(null);
        if ((event.kind === 'bankrupt' || event.kind === 'park') && ref.current?.state.phase === 'end') send({ type: 'END_TURN' });
      }} />;
    }

    const props = { state, seat, send };
    const open = (p: Panel) => { setToast(null); setPanel(p); };

    // Answering an offer with a counter-offer: the same builder, opened on the offer's terms.
    if (!botActing && panel && panel.kind === 'trade' && panel.counter && state.phase === 'trade' && state.trade) {
      return <TradeBuilder {...props} colors={colors} draft={panel.draft} counter toast={toast} onClose={() => setPanel(null)} />;
    }

    if (!botActing && panel && (state.phase === 'roll' || state.phase === 'end')) {
      const back = () => open({ kind: 'portfolio' });
      const onBuild = (group: string, square?: number) => open({ kind: 'build', group, square });
      // On a tablet the list, deed and build controls share one split screen, which keeps its own selection.
      if (tablet && panel.kind !== 'trade') {
        const first = ownedBy(state, seat)[0] ?? null;
        const initial = panel.kind === 'deed' ? { square: panel.square, group: null }
          : panel.kind === 'build' ? { square: first, group: panel.group, focus: panel.square ?? null } : { square: first, group: null };
        return <PortfolioSplit {...props} toast={toast} initial={initial} onTrade={() => open({ kind: 'trade', draft: null })} onBack={() => setPanel(null)} />;
      }
      switch (panel.kind) {
        case 'portfolio':
          return <PortfolioScreen {...props} toast={toast} onDeed={(square) => open({ kind: 'deed', square })} onBuild={onBuild} onTrade={() => open({ kind: 'trade', draft: null })} onBack={() => setPanel(null)} />;
        case 'deed':
          if (state.holdings[panel.square]) return <DeedScreen {...props} toast={toast} square={panel.square} onBuild={onBuild} onBack={back} />;
          break;
        case 'build':
          return <BuildScreen {...props} toast={toast} group={panel.group} square={panel.square} onBack={back} />;
        case 'trade':
          return <TradeBuilder {...props} colors={colors} draft={panel.draft} toast={toast} onClose={() => setPanel(null)} />;
      }
    }

    // An auction stays on screen while bots bid, as long as a human is still in it.
    if (state.phase === 'auction' && state.auction && state.players.some((p, i) => !away[i] && !p.bankrupt && !state.auction!.passed.includes(i))) {
      return <AuctionScreen state={state} colors={colors} bots={away} labels={bots} send={send} />;
    }
    if (state.phase === 'trade' && state.trade && (!away[state.trade.to] || !away[state.trade.from])) {
      const trade = state.trade;
      return <TradeReviewScreen state={state} colors={colors} bots={away} send={send} onEdit={() => { send({ type: 'CANCEL_TRADE' }); setPanel({ kind: 'trade', draft: trade }); }} onCounter={() => open({ kind: 'trade', draft: counterDraft(trade), counter: true })} />;
    }
    if (!botActing) {
      if (state.phase === 'buy') return <BuyScreen {...props} />;
      if (state.phase === 'tax') return <TaxScreen {...props} />;
      if (state.phase === 'goslow') return <GoSlowScreen {...props} />;
      if (state.phase === 'debt') return <RaiseCashScreen {...props} />;
      if (state.phase === 'roll' && acting.inJail && !acting.skipNext) return <JailScreen {...props} onManage={() => open({ kind: 'portfolio' })} />;
    }
  }

  const drawn: DrawnCard | undefined = cardEvent && cardEvent.kind === 'card' ? (() => {
    const card = CARD_BY_ID[cardEvent.id];
    const keep = cardEvent.title === 'Get out of jail free';
    const deck = keep ? t('ev.keepCard') : cardEvent.deck === 'owambe' ? t('ev.owambe') : t('ev.goslow');
    return { deck: cardEvent.deck, keep, label: t('ev.cardEye', { deck, name: state.players[cardEvent.seat]!.name }), title: card ? cardTitle(t, card) : cardEvent.title, text: card ? cardText(t, card) : cardEvent.text };
  })() : undefined;
  // Reading the card sets the token going again, towards wherever the card sends it.
  const closeCard = () => { setEvent((e) => (e && e.kind === 'card' && e.then ? e.then : null)); release(); };

  return (
    <main className="screen dark game">
      <div className="game-top">
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <h1>Lagos Tycoon</h1>
          <span>
            {remote?.onChat && (
              <button className="link" style={{ color: 'var(--sage)', alignSelf: 'auto', padding: '8px 8px' }} onClick={() => setMenu('chat')}>
                Chat{unreadChat > 0 ? <b aria-label={`${unreadChat} new`} style={{ marginLeft: 6, background: '#F28C28', color: '#14201A', borderRadius: 10, padding: '1px 7px', fontSize: 12 }}>{unreadChat}</b> : null}
              </button>
            )}
            <button className="link" style={{ color: 'var(--sage)', alignSelf: 'auto', padding: '8px 0 8px 8px' }} onClick={() => setMenu('pause')}>Menu</button>
          </span>
        </div>
        <p>Round {shown.round}{shown.rules.jackpot ? ` · Jackpot ${naira(shown.jackpot)}` : ''}</p>

        <div className="players">
          {shown.players.map((p, i) => (
            <div key={p.id} className={`pcard${i === seat ? ' active' : ''}${p.bankrupt ? ' out' : ''}`}>
              <TokenBadge seat={i} color={colors[i]!} size={26} />
              <div style={{ minWidth: 0 }}>
                <b>{p.name}{seats[i]?.bot ? ' (bot)' : ''}{remote?.connected?.[i] === false ? ' (offline)' : ''}</b>
                <span className="cash">{p.bankrupt ? 'Out' : naira(p.cash)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Board state={shown} decks drawn={drawn} colors={colors} active={seat} patterns={prefs.colourBlind} detailed={prefs.readerHints} positions={positions} moves={moves} marks={marks}>
        <Dice values={state.dice} rollKey={rolls} />
      </Board>

      <div className="game-bottom">
        <div className="msg" aria-live="polite">
          {lines.length === 0 ? <span className="new">{t('log.begin', { name: acting.name })}</span> : lines.map((l, i) => <span key={`${shown.log.length}-${i}`} className={i === 0 ? 'new' : 'old'}>{translateLog(t, l)}</span>)}
        </div>
        <Alert text={toast} />
        {remote && seats[remote.viewer]?.bot && (
          <div className="card note" role="status">
            A bot is playing for you because you missed turns.
            <button className="btn orange" style={{ marginTop: 8 }} onClick={() => remote.onBack?.()}>Take my seat back</button>
          </div>
        )}

        {drawn ? (mine ? <button className="btn orange" autoFocus onClick={closeCard}>{drawn.keep ? t('ev.keepBtn') : t('ev.okay')}</button> : null) : settling || walking ? null : botActing
          ? (remote?.holdUntil?.[seat] != null
            ? <OfflineNotice name={acting.name} until={remote.holdUntil[seat]!} isHost={!!remote.isHost} onBot={() => remote.onBot?.(seat)} />
            : <p style={{ textAlign: 'center' }}>{acting.name} is playing…</p>)
          : <>
            {state.rules.turnSeconds && timeoutAction(state) ? <TurnClock state={state} seconds={state.rules.turnSeconds} send={(a) => { setPanel(null); send(a); }} /> : null}
            <Controls state={state} seat={seat} send={send} onManage={() => setPanel({ kind: 'portfolio' })} onTrade={() => setPanel({ kind: 'trade', draft: null })} />
          </>}
      </div>
    </main>
  );
}
