/** Whot! rules and bots live in the engine (packages/engine/src/whot.ts); this re-exports them for the screens. */
import { whot } from '@lagos/engine';

export type Card = whot.Card;
export type Shape = whot.Shape;
export type Whot = whot.Whot;
export type WhotView = whot.WhotView;
export type Action = whot.Action;
export type WhotRules = whot.WhotRules;
export type Mode = whot.Mode;
export type RoundEnd = whot.RoundEnd;
export const { SHAPES, WHOT, MIN_PLAYERS, MAX_PLAYERS, MODES, ELIMINATION_MIN_PLAYERS, newGame, play, draw, nextRound, reduce, botPick, canPlay, canPlayView, viewFor, resign, active, standings, playable, topCard, bestShape, isPick, score, CLASSIC, cleanRules, modeOf } = whot;

/** The seat is no longer playing: it resigned, went out (Finish order) or was knocked out (Knockout). */
export const isGone = (v: WhotView, seat: number): boolean => v.out[seat] === true || (v.placed ?? []).includes(seat) || (v.knocked ?? []).includes(seat);
