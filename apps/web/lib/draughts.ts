/** Draughts rules and the bot live in the engine (packages/engine/src/draughts.ts); this re-exports them for the screens. */
import { draughts } from '@lagos/engine';

export type Draughts = draughts.Draughts;
export type Piece = draughts.Piece;
export type Step = draughts.Step;
export type Side = draughts.Side;
export type Level = draughts.Level;
export type Mode = draughts.Mode;
export type Options = draughts.Options;
export const { MODES, sizeOf, SIZE, QUIET_LIMIT, LEVELS, rowOf, colOf, isDark, squareName, newGame, legalSteps, movablePieces, mustCapture, count, kings, play, resign, botStep, jumpsFrom, slidesFrom } = draughts;
