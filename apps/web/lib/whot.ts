/** Whot! rules and bots live in the engine (packages/engine/src/whot.ts); this re-exports them for the screens. */
import { whot } from '@lagos/engine';

export type Card = whot.Card;
export type Shape = whot.Shape;
export type Whot = whot.Whot;
export type WhotView = whot.WhotView;
export type Action = whot.Action;
export type WhotRules = whot.WhotRules;
export const { SHAPES, WHOT, MIN_PLAYERS, MAX_PLAYERS, newGame, play, draw, reduce, botPick, canPlay, canPlayView, viewFor, resign, active, playable, topCard, bestShape, isPick, score, CLASSIC, cleanRules } = whot;
