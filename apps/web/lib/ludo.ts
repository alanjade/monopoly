/** Ludo rules, board geometry and bots live in the engine (packages/engine/src/ludo.ts); this re-exports them for the screens. */
import { ludo } from '@lagos/engine';

export type Cell = ludo.Cell;
export type Seat = ludo.Seat;
export type Ludo = ludo.Ludo;
export type Step = ludo.Step;
export type Mode = ludo.Mode;
export type ModeRules = ludo.ModeRules;
export const { TRACK, SEATS, YARD, LAST_TRACK, HOME, YARD_SLOTS, SAFE, HANDS, MODES, RULES, barred, isSafe, STALL_LIMIT, handsFor, handOf, pieceSpot, trackIndex, newGame, options, movable, roll, rollRandom, stuck, pass, move, moveSum, sumMovable, botPick, onlyMove, autoMove, resignPlayer } = ludo;
