/**
 * "Last place out" tournaments for Whot!: everyone left sits at a table of up to eight, plays one game, and the player who
 * finishes last at each table is out. Survivors are shuffled into new tables until one player is left. Pure functions: the
 * server holds the state, opens a room per table and reports the rankings here.
 */
export const TABLE_MAX = 8;

export interface Table {
  players: string[];
  /** Best first, once the game is over; `null` while it is open. */
  ranking: string[] | null;
  /** A table made after no-shows: nobody more is dropped from it, so the people who did come are not punished twice. */
  spare: boolean;
}
export interface Dropped { id: string; round: number }
export interface Elimination { rounds: Table[][]; dropped: Dropped[]; champion: string | null }

const shuffle = <T>(xs: T[], rand: () => number): T[] => {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/** Tables as even as possible, at most eight seats each and never fewer than two (except one player alone). */
export function deal(ids: string[], rand: () => number): Table[] {
  const order = shuffle(ids, rand);
  const count = Math.max(1, Math.ceil(order.length / TABLE_MAX));
  const base = Math.floor(order.length / count);
  const extra = order.length % count;
  const tables: Table[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const size = base + (i < extra ? 1 : 0);
    tables.push({ players: order.slice(at, at + size), ranking: null, spare: false });
    at += size;
  }
  return tables;
}

export function createElimination(ids: string[], rand: () => number = Math.random): Elimination {
  if (ids.length < 2 || new Set(ids).size !== ids.length) throw new Error('A tournament needs at least 2 different players.');
  return { rounds: [deal(ids, rand)], dropped: [], champion: null };
}

/** Tables with players and no ranking yet: each needs a room. */
export function openTables(el: Elimination): { round: number; index: number; table: Table }[] {
  if (el.champion !== null) return [];
  const round = el.rounds.length - 1;
  return (el.rounds[round] ?? []).map((table, index) => ({ round, index, table })).filter(({ table }) => table.ranking === null);
}

/** When every table of the last round has finished: drops the last of each, then deals the survivors or names the champion. */
function settle(el: Elimination, rand: () => number): void {
  const round = el.rounds.length - 1;
  const tables = el.rounds[round]!;
  if (tables.some((t) => t.ranking === null)) return;
  const survivors: string[] = [];
  for (const t of tables) {
    const order = t.ranking!;
    if (t.spare || order.length < 2) survivors.push(...order);
    else { survivors.push(...order.slice(0, -1)); el.dropped.push({ id: order[order.length - 1]!, round }); }
  }
  if (survivors.length === 1) el.champion = survivors[0]!;
  else el.rounds.push(deal(survivors, rand));
}

function open(el: Elimination, round: number, index: number): Table {
  const table = el.rounds[round]?.[index];
  if (el.champion !== null || round !== el.rounds.length - 1 || !table || table.ranking !== null) throw new Error('That table is not being played.');
  return table;
}

/** A finished game: `ranking` lists every player at the table, best first. */
export function reportTable(el: Elimination, round: number, index: number, ranking: string[], rand: () => number = Math.random): Elimination {
  const next = structuredClone(el);
  const table = open(next, round, index);
  if (ranking.length !== table.players.length || new Set(ranking).size !== ranking.length || ranking.some((id) => !table.players.includes(id))) {
    throw new Error('The ranking must list each player at the table once.');
  }
  table.ranking = ranking.slice();
  settle(next, rand);
  return next;
}

/**
 * The table's deadline passed with some players missing. They are out. Two or more who came play on at a new table (new room);
 * one who came goes through; if nobody came, the first listed goes through so the tournament can continue.
 */
export function noShow(el: Elimination, round: number, index: number, present: string[], rand: () => number = Math.random): Elimination {
  const next = structuredClone(el);
  const table = open(next, round, index);
  const here = table.players.filter((id) => present.includes(id));
  const kept = here.length > 0 ? here : table.players.slice(0, 1);
  for (const id of table.players) if (!kept.includes(id)) next.dropped.push({ id, round });
  if (kept.length >= 2) next.rounds[round]![index] = { players: kept, ranking: null, spare: true };
  else { table.players = kept; table.ranking = kept.slice(); table.spare = true; }
  settle(next, rand);
  return next;
}

/** Final places so far, best first. Players dropped in the same round share a place (the best of the places they cover). */
export function placings(el: Elimination, total: number): { id: string; place: number }[] {
  const out: { id: string; place: number }[] = [];
  if (el.champion !== null) out.push({ id: el.champion, place: 1 });
  let alive = total;
  const rounds = new Map<number, string[]>();
  for (const d of el.dropped) rounds.set(d.round, [...(rounds.get(d.round) ?? []), d.id]);
  const aliveAt = [...rounds.keys()].sort((a, b) => a - b).map((r) => { const n = alive; alive -= rounds.get(r)!.length; return { r, n }; });
  for (const { r, n } of aliveAt.reverse()) {
    const ids = rounds.get(r)!;
    for (const id of ids) out.push({ id, place: n - ids.length + 1 });
  }
  return out;
}
