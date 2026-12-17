/**
 * Single-elimination tournaments for two-player Draughts and Whot! matches. Pure functions: the server holds the state,
 * opens a room for each ready match and reports results here. Players' phones never report results.
 */
export type TournamentGame = 'draughts' | 'whot';
/** Games a player must win to take a match. Whot! has luck in the deal, so it is best of three. */
export const WINS_NEEDED: Record<TournamentGame, number> = { draughts: 1, whot: 2 };
/** Drawn games after which the match goes to the tiebreak (most pieces left, or fewest card points). */
export const MAX_DRAWS = 2;
export const MAX_PLAYERS = 16;

export interface Match {
  /** Player ids. `null` is a place not filled yet, or a bye in the first round. */
  players: [string | null, string | null];
  wins: [number, number];
  draws: number;
  winner: string | null;
}
export interface Tournament { game: TournamentGame; rounds: Match[][]; champion: string | null }

const empty = (): Match => ({ players: [null, null], wins: [0, 0], draws: 0, winner: null });

/** Puts the winner of a match into the next round, or names the champion. Changes `t` in place. */
function advance(t: Tournament, round: number, index: number, winner: string): void {
  t.rounds[round]![index]!.winner = winner;
  const next = t.rounds[round + 1]?.[index >> 1];
  if (next) next.players[index % 2 as 0 | 1] = winner;
  else t.champion = winner;
}

/** Draws the bracket at random. When the field is not a power of two, some players get a first-round bye. */
export function createTournament(game: TournamentGame, ids: string[], rand: () => number = Math.random): Tournament {
  if (ids.length < 2 || ids.length > MAX_PLAYERS || new Set(ids).size !== ids.length) throw new Error(`A tournament needs 2 to ${MAX_PLAYERS} different players.`);
  const order = ids.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const slots = 2 ** Math.ceil(Math.log2(order.length));
  const rounds: Match[][] = [];
  for (let n = slots / 2; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, empty));
  const t: Tournament = { game, rounds, champion: null };
  rounds[0]!.forEach((m, i) => { m.players = [order[i]!, order[slots - 1 - i] ?? null]; });
  rounds[0]!.forEach((m, i) => { if (m.players[1] === null) advance(t, 0, i, m.players[0]!); });
  return t;
}

/** Matches with both players known and no winner yet: each needs a room. */
export function openMatches(t: Tournament): { round: number; index: number; match: Match }[] {
  return t.rounds.flatMap((r, round) => r.map((match, index) => ({ round, index, match }))
    .filter(({ match }) => match.winner === null && match.players.every((p) => p !== null)));
}

/** Which of the two moves first in the match's next game: it swaps every game. */
export const firstMover = (m: Match): 0 | 1 => ((m.wins[0] + m.wins[1] + m.draws) % 2) as 0 | 1;

function copyOpen(t: Tournament, round: number, index: number): { next: Tournament; match: Match } {
  const next = structuredClone(t);
  const match = next.rounds[round]?.[index];
  if (!match || match.winner !== null || match.players.some((p) => p === null)) throw new Error('That match is not being played.');
  return { next, match };
}

/**
 * Records one finished game. `winner` is `null` for a draw. On the last allowed draw the server must also pass
 * `tiebreak`; if the sides are level there too, whoever moved second in that game goes through.
 */
export function reportGame(t: Tournament, round: number, index: number, winner: string | null, tiebreak: string | null = null): Tournament {
  const { next, match } = copyOpen(t, round, index);
  const seat = (id: string): 0 | 1 => {
    const s = match.players.indexOf(id);
    if (s < 0) throw new Error('That player is not in this match.');
    return s as 0 | 1;
  };
  if (winner !== null) {
    const s = seat(winner);
    match.wins[s]++;
    if (match.wins[s] >= WINS_NEEDED[t.game]) advance(next, round, index, winner);
    return next;
  }
  const second = match.players[1 - firstMover(match)]!;
  match.draws++;
  if (match.draws >= MAX_DRAWS) {
    const through = tiebreak ?? second;
    seat(through);
    advance(next, round, index, through);
  }
  return next;
}

/** A player who does not show, or leaves for good, loses the match. */
export function forfeit(t: Tournament, round: number, index: number, loser: string): Tournament {
  const { next, match } = copyOpen(t, round, index);
  const s = match.players.indexOf(loser);
  if (s < 0) throw new Error('That player is not in this match.');
  advance(next, round, index, match.players[1 - s]!);
  return next;
}
