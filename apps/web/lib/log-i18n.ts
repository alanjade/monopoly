import { CARDS } from '@lagos/engine';
import type { Key, T, Vars } from './i18n';
import { cardTitle } from './card-i18n';

/**
 * The game log is written in English by the engine, and other code reads those lines (sounds, event cards, the auction
 * screen), so the English text stays as it is. This turns a line into the player's language only where it is shown.
 * Every line the engine can write has a pattern here: test/log-i18n.test.ts plays whole games and fails on a line without one.
 * Order matters where two patterns could match the same line (more specific first).
 */
type Rule = [RegExp, Key, (m: RegExpMatchArray, t: T) => Vars];
const N = (m: RegExpMatchArray): Vars => ({ name: m[1]! });
const money = (s: string | undefined): string => `₦${s}`;

const RULES: Rule[] = [
  [/^(.+) wins the ₦(\d+) Free Parking jackpot$/, 'log.jackpot', (m) => ({ ...N(m), amount: money(m[2]) })],
  [/^(.+) wins$/, 'log.wins', N],
  [/^(.+) is bankrupt$/, 'log.bankrupt', N],
  [/^The trade with (.+) was cancelled$/, 'log.tradeCancelledWith', N],
  [/^(.+) resigned$/, 'log.resigned', N],
  [/^(.+) owes the ₦(\d+) jail fee and must raise cash$/, 'log.jailFeeOwes', (m) => ({ ...N(m), amount: money(m[2]) })],
  [/^(.+) owes ₦(\d+) and must raise cash$/, 'log.owes', (m) => ({ ...N(m), amount: money(m[2]) })],
  [/^(.+) goes to jail$/, 'log.jail', N],
  [/^(.+) passes GO \(\+₦(\d+)\)$/, 'log.passGo', (m) => ({ ...N(m), amount: money(m[2]) })],
  [/^(.+) pays ₦(\d+) rent to (.+)$/, 'log.rent', (m) => ({ ...N(m), amount: money(m[2]), other: m[3]! })],
  [/^(.+) pays ₦(\d+) (.+)$/, 'log.taxPay', (m) => ({ ...N(m), amount: money(m[2]), square: m[3]! })],
  [/^(.+) drew "(.+)"$/, 'log.drew', (m, t) => ({ ...N(m), card: titleOf(t, m[2]!) })],
  [/^Auction started for (.+)$/, 'log.auctionStart', (m) => ({ square: m[1]! })],
  [/^(.+) won (.+) for ₦(\d+)$/, 'log.auctionWon', (m) => ({ ...N(m), square: m[2]!, amount: money(m[3]) })],
  [/^(.+) went unsold$/, 'log.auctionUnsold', (m) => ({ square: m[1]! })],
  [/^(.+) sits in the go-slow and misses a move$/, 'log.waitSlow', N],
  [/^(.+) rolled three doubles$/, 'log.triples', N],
  [/^(.+) rolled (\d+) \+ (\d+)$/, 'log.rolled', (m) => ({ ...N(m), a: m[2]!, b: m[3]! })],
  [/^(.+) bought (.+) for ₦(\d+)$/, 'log.bought', (m) => ({ ...N(m), square: m[2]!, amount: money(m[3]) })],
  [/^(.+) declined the trade$/, 'log.rejected', N],
  [/^(.+) declined (.+)$/, 'log.declined', (m) => ({ ...N(m), square: m[2]! })],
  [/^(.+) stays unsold$/, 'log.staysUnsold', (m) => ({ square: m[1]! })],
  [/^(.+) paid ₦(\d+) for an okada and beat the go-slow$/, 'log.okada', (m) => ({ ...N(m), amount: money(m[2]) })],
  [/^(.+) paid ₦(\d+) to leave jail$/, 'log.jailPaid', (m) => ({ ...N(m), amount: money(m[2]) })],
  [/^(.+) paid the ₦(\d+) debt$/, 'log.debtPaid', (m) => ({ ...N(m), amount: money(m[2]) })],
  [/^(.+) paid ₦(\d+) (.+)$/, 'log.paidTax', (m) => ({ ...N(m), amount: money(m[2]), square: m[3]! })],
  [/^(.+) will wait out the go-slow$/, 'log.waits', N],
  [/^(.+) bids ₦(\d+)$/, 'log.bid', (m) => ({ ...N(m), amount: money(m[2]) })],
  [/^(.+) passes$/, 'log.pass', N],
  [/^(.+) used a Get out of jail free card$/, 'log.jailCard', N],
  [/^(.+) unmortgaged (.+)$/, 'log.unmortgaged', (m) => ({ ...N(m), square: m[2]! })],
  [/^(.+) mortgaged (.+)$/, 'log.mortgaged', (m) => ({ ...N(m), square: m[2]! })],
  [/^(.+) built on (.+) \((hotel|(\d+) house\(s\))\)$/, 'log.built', (m, t) => ({ ...N(m), square: m[2]!, level: m[4] ? t('log.levelHouses', { n: m[4] }) : t('log.levelHotel') })],
  [/^(.+) sold a house on (.+)$/, 'log.soldHouse', (m) => ({ ...N(m), square: m[2]! })],
  [/^(.+) offers a trade to (.+)$/, 'log.offer', (m) => ({ ...N(m), other: m[2]! })],
  [/^(.+) counter-offers (.+)$/, 'log.counter', (m) => ({ ...N(m), other: m[2]! })],
  [/^(.+) accepted the trade with (.+)$/, 'log.accepted', (m) => ({ ...N(m), other: m[2]! })],
  [/^(.+) cancelled the trade$/, 'log.cancelled', N],
];

const titleOf = (t: T, title: string): string => { const c = CARDS.find((x) => x.title === title); return c ? cardTitle(t, c) : title; };

/** One engine log line in the player's language. A line no pattern knows is shown as the engine wrote it. */
export function translateLog(t: T, line: string): string {
  for (const [re, key, vars] of RULES) {
    const m = line.match(re);
    if (m) return t(key, vars(m, t));
  }
  return line;
}

/** True when a pattern recognises the line (used by the test that keeps the patterns in step with the engine). */
export const isKnownLogLine = (line: string): boolean => RULES.some(([re]) => re.test(line));
