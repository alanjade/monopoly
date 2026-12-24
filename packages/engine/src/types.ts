import type { DeckName } from './cards';

export type SquareKind = 'go' | 'prop' | 'station' | 'utility' | 'tax' | 'card' | 'jail' | 'park' | 'gotojail';

export interface Square {
  i: number;
  name: string;
  kind: SquareKind;
  price?: number;   // props, stations, utilities
  group?: string;   // colour set for props
  amount?: number;  // tax
  deck?: 'owambe' | 'goslow';
}

export interface Player {
  id: string;
  name: string;
  cash: number;
  pos: number;
  inJail: boolean;
  jailTurns: number;
  bankrupt: boolean;
  jailCards: DeckName[]; // Get out of jail free cards held, by the deck they came from
  skipNext?: boolean;      // stuck in a go-slow: the next move is missed
  rentCollected?: number;  // running total, for the standings
  bankruptRound?: number;
}

export interface Holding { owner: number; houses: number; mortgaged: boolean }

export type Phase = 'roll' | 'buy' | 'tax' | 'goslow' | 'auction' | 'debt' | 'trade' | 'end' | 'over';

/** One side of a trade. */
export interface TradeSide { cash: number; squares: number[]; jailCards: number }
/** An earlier offer in the same negotiation, kept so both players can see how it moved. */
export interface TradeStep { from: number; to: number; give: TradeSide; get: TradeSide }
/**
 * A pending offer: `from` gives `give` and gets `get` from `to`. When `to` counters, the trade is replaced by a new one
 * with the seats swapped; `counters` says how many times that has happened and `history` holds the offers that came before.
 */
export interface Trade { from: number; to: number; give: TradeSide; get: TradeSide; resume: 'roll' | 'end'; counters?: number; history?: TradeStep[] }

export interface Auction { square: number; high: number; highBidder: number | null; passed: number[]; toAct: number }
/** `moveBy` is set when the debt is the compulsory jail fee: once paid, the player leaves jail and moves that many squares. */
export interface Debt { to: number | null; amount: number; resume: 'roll' | 'end'; moveBy?: number }

/** What was lost in the most recent bankruptcy, for the Bankruptcy screen. */
export interface Bankruptcy { seat: number; to: number | null; owed: number; cash: number; properties: number }

export interface GameState {
  players: Player[];
  holdings: Record<number, Holding>;
  turn: number;            // index into players
  phase: Phase;
  dice: [number, number];
  doublesInRow: number;
  lastRollDouble: boolean;
  rng: number;             // deterministic RNG state, advanced by the reducer
  round: number;
  log: string[];
  winner: number | null;
  auction: Auction | null;
  debt: Debt | null;
  trade: Trade | null;
  lastProposalRound: number[];           // round in which each player last proposed a trade (0 = never); lets bots and UIs rate-limit offers
  rules: { jackpot: boolean; auctionOnDecline?: boolean; buildEvenly?: boolean; turnSeconds?: number }; // jackpot: taxes and fines go to the pot. The next two default to on (older saves lack them). turnSeconds: seconds a player has per move, absent or 0 for no limit.
  jackpot: number;
  decks: Record<DeckName, { draw: string[]; discard: string[] }>;
  lastCard: string | null;               // id of the card drawn most recently, for the UI
  lastBankruptcy?: Bankruptcy;
  biggestBuy?: { square: number; price: number; by?: number }; // the priciest purchase at the table; by = the seat that made it (absent in older saves)
}

export type Action =
  | { type: 'ROLL' }
  | { type: 'BUY' }
  | { type: 'DECLINE' }
  | { type: 'PAY_TAX'; choice: 'percent' | 'flat' }
  | { type: 'PAY_OKADA' }
  | { type: 'WAIT_IT_OUT' }
  | { type: 'PAY_JAIL' }
  | { type: 'USE_JAIL_CARD' }
  | { type: 'END_TURN' }
  | { type: 'MORTGAGE'; square: number }
  | { type: 'UNMORTGAGE'; square: number }
  | { type: 'BUILD'; square: number }
  | { type: 'SELL_HOUSE'; square: number }
  | { type: 'BID'; amount: number }
  | { type: 'PASS_BID' }
  | { type: 'PROPOSE_TRADE'; to: number; give: TradeSide; get: TradeSide }
  | { type: 'COUNTER_TRADE'; give: TradeSide; get: TradeSide } // from the invited player: `give` is what they give, `get` what they get
  | { type: 'ACCEPT_TRADE' }
  | { type: 'REJECT_TRADE' }
  | { type: 'CANCEL_TRADE' }
  | { type: 'PAY_DEBT' }
  | { type: 'DECLARE_BANKRUPT' };
