import { BOARD, CARDS, CARD_BY_ID } from '@lagos/engine';
import type { GameState, TradeSide } from '@lagos/engine';
import { naira } from './geo';
import { levelText } from './property';

/**
 * A drawn card. `then` is the card drawn straight after it, when the first one moved the token onto another card square
 * ("Go back 3" from Go-Slow lands on Owambe, which draws again): the first card is shown first, the next once the token has arrived.
 */
export type CardEvent = { kind: 'card'; seat: number; deck: 'owambe' | 'goslow'; id: string; title: string; text: string; then?: CardEvent };

export type GameEvent =
  | CardEvent
  | { kind: 'tax'; seat: number; name: string; amount: number }
  | { kind: 'go'; seat: number; amount: number; balance: number; round: number }
  | { kind: 'jackpot'; seat: number; amount: number; balance: number }
  | { kind: 'park'; seat: number }
  | { kind: 'jail'; seat: number }
  /** A trade offer was answered. `seat` is the player who made it. */
  | { kind: 'trade'; seat: number; to: string; accepted: boolean; give: TradeSide; get: TradeSide }
  | { kind: 'rent'; seat: number; place: string; /** the square and its buildings, kept apart so the card can say the level in the player's language */ square?: string; houses?: number; owner: string; amount: number; balance: number }
  | { kind: 'bankrupt'; seat: number; to: string | null; owed: number; cash: number; properties: number; left: number };

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What just happened to the player whose turn it was, worked out from the engine's new log lines.
 * Returns the most important event (card, jail, jackpot, tax, then passing GO), or null.
 */
export function detectEvent(prev: GameState, next: GameState): GameEvent | null {
  if (next.log.length <= prev.log.length) return null;
  const t = prev.phase === 'trade' && !next.trade ? prev.trade : null;
  if (t) {
    const last = next.log[next.log.length - 1]!;
    const to = next.players[t.to]!.name;
    const accepted = last.startsWith(`${to} accepted the trade with `);
    // A cancelled or lapsed offer needs no card: the proposer did it, or watched the clock.
    return accepted || last === `${to} declined the trade` ? { kind: 'trade', seat: t.from, to, accepted, give: t.give, get: t.get } : null;
  }
  const seat = prev.turn;
  const me = next.players[seat];
  if (!me) return null;
  const out = next.lastBankruptcy;
  if (me.bankrupt && !prev.players[seat]!.bankrupt && out) {
    return {
      kind: 'bankrupt', seat, owed: out.owed, cash: out.cash, properties: out.properties,
      to: out.to === null ? null : next.players[out.to]!.name, left: next.players.filter((p) => !p.bankrupt).length,
    };
  }
  const lines = next.log.slice(prev.log.length).filter((l) => l.startsWith(`${me.name} `));
  const find = (re: RegExp): RegExpMatchArray | null => { for (const l of lines) { const m = l.match(re); if (m) return m; } return null; };
  const n = escape(me.name);

  // A go-slow card that asks for a choice has a screen of its own.
  if (next.phase === 'goslow') return null;
  // Every card drawn this turn, in order. The engine only remembers the last one (`lastCard`), but the log has them all, and a card can
  // send the token to another card square. The earlier cards are the ones that move a token, whose titles are all different.
  const titles = lines.map((l) => l.match(new RegExp(`^${n} drew "(.+)"$`))?.[1]).filter((x): x is string => x !== undefined);
  const drawn = titles.map((title, i) => (i === titles.length - 1 && next.lastCard ? CARD_BY_ID[next.lastCard] : CARDS.find((c) => c.title === title))).filter((c) => c !== undefined);
  if (drawn.length > 0) {
    return drawn.reduceRight<CardEvent | undefined>((then, c) => ({ kind: 'card', seat, deck: c.deck, id: c.id, title: c.title, text: c.text, ...(then ? { then } : {}) }), undefined)!;
  }
  if (find(new RegExp(`^${n} (goes to jail|rolled three doubles)`))) return { kind: 'jail', seat };
  const jack = find(new RegExp(`^${n} wins the ₦(\\d+) Free Parking jackpot`));
  if (jack) return { kind: 'jackpot', seat, amount: Number(jack[1]), balance: me.cash };
  // Landing on Free Parking with nothing to collect (no jackpot, or an empty pot).
  if (prev.phase === 'roll' && next.phase === 'end' && !me.inJail && BOARD[me.pos]!.kind === 'park' && prev.players[seat]!.pos !== me.pos) return { kind: 'park', seat };
  const rent = find(new RegExp(`^${n} pays ₦(\\d+) rent to (.+)$`));
  if (rent && next.phase !== 'debt') {
    const sq = BOARD[me.pos]!; const houses = next.holdings[me.pos]?.houses ?? 0;
    const place = houses ? `${sq.name} · ${levelText(houses).toLowerCase()}` : sq.name;
    return { kind: 'rent', seat, place, square: sq.name, houses, owner: rent[2]!, amount: Number(rent[1]), balance: me.cash };
  }
  const tax = find(new RegExp(`^${n} pays ₦(\\d+) (.+)$`));
  if (tax && BOARD.some((s) => s.kind === 'tax' && s.name === tax[2])) return { kind: 'tax', seat, name: tax[2]!, amount: Number(tax[1]) };
  const go = find(new RegExp(`^${n} passes GO \\(\\+₦(\\d+)\\)`));
  if (go) return { kind: 'go', seat, amount: Number(go[1]), balance: me.cash, round: next.round };
  return null;
}

export const money = naira;
