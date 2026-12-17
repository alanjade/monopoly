/**
 * Ayò Ọlọ́pọ́n: 12 houses of 4 seeds. Side 0 owns houses 0-5, side 1 houses 6-11, and seeds are sown one per house in
 * rising order (anticlockwise), skipping the house they came from. Ending on an opponent's house that now holds 2 or 3
 * captures it, and so on backwards along their row. A capture that would empty their whole row is forfeited. If their row
 * is empty you must give them seeds. More than 24 seeds wins.
 */
export type Side = 0 | 1;
export interface Ayo { pits: number[]; store: [number, number]; turn: Side; winner: Side | null; draw: boolean; last: number | null; quiet: number; /** The winner won because the other side gave up. */ resigned?: boolean }
export type Level = 'easy' | 'medium' | 'hard';
/** Turns without a capture after which each player keeps the seeds on their own side (stops endless circling). */
export const QUIET_LIMIT = 100;

export const newGame = (): Ayo => ({ pits: Array(12).fill(4), store: [0, 0], turn: 0, winner: null, draw: false, last: null, quiet: 0 });
export const sideOf = (pit: number): Side => (pit < 6 ? 0 : 1);
const rowSeeds = (pits: number[], side: Side): number => pits.slice(side * 6, side * 6 + 6).reduce((a, b) => a + b, 0);

function sow(pits: number[], from: number): { pits: number[]; end: number } {
  const next = pits.slice();
  let seeds = next[from]!, at = from;
  next[from] = 0;
  while (seeds > 0) {
    at = (at + 1) % 12;
    if (at === from) continue;
    next[at]!++; seeds--;
  }
  return { pits: next, end: at };
}

/** The houses the player to move may sow. */
export function legalMoves(g: Ayo): number[] {
  if (g.winner !== null || g.draw) return [];
  const mine = [0, 1, 2, 3, 4, 5].map((i) => g.turn * 6 + i).filter((i) => g.pits[i]! > 0);
  const them = (1 - g.turn) as Side;
  return rowSeeds(g.pits, them) > 0 ? mine : mine.filter((i) => rowSeeds(sow(g.pits, i).pits, them) > 0);
}

const finish = (g: Ayo): Ayo => {
  const [a, b] = g.store;
  return { ...g, winner: a === b ? null : a > b ? 0 : 1, draw: a === b };
};

/** Nobody can go on: each side keeps what is in its row. */
const sweep = (g: Ayo): Ayo => finish({ ...g, store: [g.store[0] + rowSeeds(g.pits, 0), g.store[1] + rowSeeds(g.pits, 1)], pits: Array(12).fill(0) });

export function play(g: Ayo, pit: number): Ayo {
  if (!legalMoves(g).includes(pit)) throw new Error('Illegal move');
  const { pits, end } = sow(g.pits, pit);
  const them = (1 - g.turn) as Side;
  const taken: number[] = [];
  for (let i = end; i >= 0 && sideOf(i) === them && (pits[i] === 2 || pits[i] === 3); i--) taken.push(i);
  const won = taken.reduce((n, i) => n + pits[i]!, 0);
  const store: [number, number] = [...g.store];
  if (won > 0 && won < rowSeeds(pits, them)) {
    for (const i of taken) pits[i] = 0;
    store[g.turn] += won;
  }
  const quiet = store[g.turn] > g.store[g.turn] ? 0 : g.quiet + 1;
  const next: Ayo = { ...g, pits, store, turn: them, last: pit, quiet };
  if (store[g.turn] > 24) return finish(next);
  if (quiet >= QUIET_LIMIT || legalMoves(next).length === 0) return sweep(next);
  return next;
}

/** `side` gives the game up; the other side wins. */
export function resign(g: Ayo, side: Side): Ayo {
  if (g.winner !== null || g.draw) return g;
  return { ...g, winner: (1 - side) as Side, resigned: true };
}

const DEPTH: Record<Level, number> = { easy: 1, medium: 5, hard: 9 };

function search(g: Ayo, depth: number, alpha: number, beta: number): number {
  const lead = g.store[g.turn] - g.store[1 - g.turn]!;
  if (g.winner !== null) return g.winner === g.turn ? 1000 + lead : -1000 + lead;
  if (g.draw) return 0;
  if (depth === 0) return lead;
  for (const m of legalMoves(g)) {
    alpha = Math.max(alpha, -search(play(g, m), depth - 1, -beta, -alpha));
    if (alpha >= beta) break;
  }
  return alpha;
}

/** The house the bot sows. Equal choices are broken with `rand`; easy often just picks any house. */
export function botMove(g: Ayo, level: Level = 'medium', rand: () => number = Math.random): number {
  const moves = legalMoves(g);
  const any = () => moves[Math.floor(rand() * moves.length)]!;
  if (level === 'easy' && rand() < 0.4) return any();
  const scores = moves.map((m) => -search(play(g, m), DEPTH[level] - 1, -Infinity, Infinity));
  const best = Math.max(...scores);
  const top = moves.filter((_, i) => scores[i] === best);
  return top[Math.floor(rand() * top.length)]!;
}
