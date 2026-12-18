import { describe, expect, it } from 'vitest';
import { createElimination, deal, noShow, openTables, placings, reportTable } from '../src/tournament-table';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const seq = (n = 0) => () => ((n = (n * 7 + 3) % 11), n / 11);

describe('deal', () => {
  it.each([[2, [2]], [3, [3]], [8, [8]], [9, [5, 4]], [13, [7, 6]], [16, [8, 8]], [17, [6, 6, 5]]])('%i players', (n, sizes) => {
    const t = deal(ids(n), seq());
    expect(t.map((x) => x.players.length)).toEqual(sizes);
    expect(t.flatMap((x) => x.players).sort()).toEqual(ids(n).sort());
  });
});

describe('last place out', () => {
  it('drops the last of each table until one player is left', () => {
    let el = createElimination(ids(8), seq());
    const tables: number[] = [];
    while (el.champion === null) {
      const open = openTables(el);
      tables.push(open.length);
      for (const { round, index, table } of open) el = reportTable(el, round, index, table.players, seq(round + index));
    }
    expect(tables).toEqual([1, 1, 1, 1, 1, 1, 1]); // one table of eight: 8 -> 7 -> 6 -> ... -> 1
    expect(el.dropped).toHaveLength(7);
    const p = placings(el, 8);
    expect(p).toHaveLength(8);
    expect(p.find((x) => x.place === 1)!.id).toBe(el.champion);
    expect(p.map((x) => x.place).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    // Two tables: the two dropped in round one share a place.
    let big = createElimination(ids(16), seq());
    for (const { round, index, table } of openTables(big)) big = reportTable(big, round, index, table.players, seq(1));
    expect(placings(big, 16).filter((x) => x.place === 15)).toHaveLength(2);
  });

  it('a table of two is the final: the winner is champion, the other second', () => {
    const el = reportTable(createElimination(['a', 'b'], seq()), 0, 0, ['b', 'a']);
    expect(el.champion).toBe('b');
    expect(placings(el, 2)).toEqual([{ id: 'b', place: 1 }, { id: 'a', place: 2 }]);
    expect(openTables(el)).toEqual([]);
  });

  it('waits for every table of the round', () => {
    let el = createElimination(ids(9), seq());
    const [a, b] = el.rounds[0]!;
    el = reportTable(el, 0, 0, a!.players);
    expect(el.rounds).toHaveLength(1);
    el = reportTable(el, 0, 1, b!.players);
    expect(el.rounds).toHaveLength(2);
    expect(el.rounds[1]!.flatMap((t) => t.players)).toHaveLength(7);
  });

  it('rejects a ranking that is not each player once, and a table that is already finished', () => {
    const el = createElimination(ids(3), seq());
    expect(() => reportTable(el, 0, 0, ['p0', 'p1'])).toThrow();
    expect(() => reportTable(el, 0, 0, ['p0', 'p0', 'p1'])).toThrow();
    expect(() => reportTable(el, 0, 0, ['p0', 'p1', 'zz'])).toThrow();
    const done = reportTable(el, 0, 0, el.rounds[0]![0]!.players);
    expect(() => reportTable(done, 0, 0, el.rounds[0]![0]!.players)).toThrow();
  });
});

describe('no-shows', () => {
  it('absent players are out and the others play on at a new table with nobody else dropped', () => {
    let el = createElimination(ids(4), seq());
    const [x, y, z, w] = el.rounds[0]![0]!.players as [string, string, string, string];
    el = noShow(el, 0, 0, [x, y, z]);
    expect(el.dropped).toEqual([{ id: w, round: 0 }]);
    expect(openTables(el)).toHaveLength(1);
    expect(openTables(el)[0]!.table).toMatchObject({ players: [x, y, z], spare: true });
    el = reportTable(el, 0, 0, [x, y, z]); // spare: nobody more is dropped
    expect(el.dropped).toHaveLength(1);
    expect(el.rounds[1]![0]!.players.sort()).toEqual([x, y, z].sort());
  });

  it('one player who came goes through; if nobody came the first listed does', () => {
    const el = createElimination(ids(2), seq());
    const [a, b] = el.rounds[0]![0]!.players as [string, string];
    expect(noShow(el, 0, 0, [b]).champion).toBe(b);
    expect(noShow(el, 0, 0, []).champion).toBe(a);
    expect(placings(noShow(el, 0, 0, [b]), 2)).toEqual([{ id: b, place: 1 }, { id: a, place: 2 }]);
  });
});
