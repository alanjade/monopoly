import { describe, expect, it } from 'vitest';
import { whot } from '../src';
import type { BotLevel } from '../src';

const c = (id: number, shape: whot.Card['shape'], n: number): whot.Card => ({ id, shape, n });
const KNOCKOUT: whot.WhotRules = { ...whot.CLASSIC, mode: 'knockout' };
const FINISH: whot.WhotRules = { ...whot.CLASSIC, mode: 'finish' };
const TOP = c(50, 'circle', 4);
/** A game with set hands and a set top card. The seat count decides whether the mode applies (three or more). */
const rig = (hands: whot.Card[][], rules: whot.WhotRules, extra: Partial<whot.Whot> = {}): whot.Whot => {
  const g = whot.newGame(hands.length, 7, rules);
  return { ...g, hands, pile: [TOP], market: Array.from({ length: 20 }, (_, i) => c(100 + i, 'square', 3)), turn: 0, want: null, pick: 0, pickN: null, ...extra };
};
/** Every other seat holds cards that cannot be played on the circle 4. */
const stuck = (...totals: number[]): whot.Card[][] => totals.map((n, i) => [c(60 + i * 3, 'square', n)]);

describe('whot modes: rules', () => {
  it('keeps a mode that is known, and leaves classic out so the classic rules look as they always did', () => {
    expect(whot.cleanRules({ mode: 'knockout' })).toEqual({ ...whot.CLASSIC, mode: 'knockout' });
    expect(whot.cleanRules({ mode: 'finish' })).toEqual({ ...whot.CLASSIC, mode: 'finish' });
    expect(whot.cleanRules({ mode: 'classic' })).toEqual(whot.CLASSIC);
    expect(whot.cleanRules({ mode: 'sudden death' })).toEqual(whot.CLASSIC);
    expect(whot.cleanRules({ mode: 5 })).toEqual(whot.CLASSIC);
    expect(whot.modeOf(undefined)).toBe('classic');
    expect(whot.modeOf({ mode: 'finish' })).toBe('finish');
  });
  it('is only for three or four players: with two the game is classic', () => {
    expect(whot.newGame(2, 1, KNOCKOUT).rules).toEqual(whot.CLASSIC);
    expect(whot.newGame(2, 1, FINISH).rules).toEqual(whot.CLASSIC);
    expect(whot.newGame(3, 1, KNOCKOUT).rules).toEqual(KNOCKOUT);
    expect(whot.newGame(4, 1, FINISH).rules).toEqual(FINISH);
    expect(whot.newGame(3, 1, KNOCKOUT)).toMatchObject({ round: 1, starter: 0 });
    expect(whot.newGame(3, 1, FINISH).round).toBeUndefined();
  });
});

describe('whot modes: places in a classic game', () => {
  it('the winner is first, the others follow by the total they hold (fewer cards first on a tie, then the lower seat)', () => {
    const g = rig([[c(1, 'circle', 7)], [c(2, 'square', 9)], [c(3, 'square', 2), c(4, 'square', 3)], [c(5, 'square', 5)]], whot.CLASSIC);
    const done = whot.play(g, 1);
    expect(done.winner).toBe(0);
    // seat 2 holds 2 + 3 = 5 in two cards, seat 3 holds 5 in one card: seat 3 first
    expect(whot.standings(done)).toEqual([0, 3, 2, 1]);
  });
  it('players who resigned come after everyone else, the first to leave last of all', () => {
    let g = rig([[c(1, 'circle', 7)], [c(2, 'square', 6)], [c(3, 'square', 8)], [c(4, 'square', 3)]], whot.CLASSIC);
    g = whot.resign(g, 2);
    g = whot.resign(g, 1);
    expect(g.winner).toBeNull();
    g = whot.play(g, 1);
    expect(g.winner).toBe(0);
    expect(whot.standings(g)).toEqual([0, 3, 1, 2]);
  });
  it('the last player left wins when the others resign, and the places still add up', () => {
    let g = rig(stuck(4, 6, 8), whot.CLASSIC);
    g = whot.resign(whot.resign(g, 0), 1);
    expect(g.winner).toBe(2);
    expect(whot.standings(g)).toEqual([2, 1, 0]);
  });
  it('a market that closes ranks the others by their hands', () => {
    const g = whot.draw(rig([[c(1, 'cross', 9)], [c(2, 'square', 2)], [c(3, 'square', 7)]], whot.CLASSIC, { market: [] }));
    expect(g.winner).toBe(1);
    expect(whot.standings(g)).toEqual([1, 2, 0]);
  });
  it('the view shows the places once the game is over, and not before', () => {
    const g = rig([[c(1, 'circle', 7)], [c(2, 'square', 9)], [c(3, 'square', 2)]], whot.CLASSIC);
    expect(whot.viewFor(g, 0).standings).toBeNull();
    expect(whot.viewFor(whot.play(g, 1), 2).standings).toEqual([0, 2, 1]);
  });
});

describe('whot modes: finish order', () => {
  const start = () => rig([[c(1, 'circle', 7), c(2, 'circle', 9)], [c(3, 'circle', 10), c(4, 'circle', 11)], [c(5, 'square', 5), c(6, 'square', 6)], [c(7, 'square', 2), c(8, 'square', 3)]], FINISH);
  it('a player who plays their last card is placed, and the game goes on without them', () => {
    let g = rig([[c(1, 'circle', 7)], [c(3, 'circle', 10), c(4, 'circle', 11)], [c(5, 'square', 5), c(6, 'square', 6)]], FINISH);
    g = whot.play(g, 1);
    expect(g.placed).toEqual([0]);
    expect(g.winner).toBeNull();
    expect(g.turn).toBe(1);
    expect(whot.active(g)).toEqual([1, 2]);
  });
  it('play skips the seats that are placed', () => {
    let g = start();
    g = whot.play(g, 1); // seat 0 plays one of two
    g = whot.play(g, 3); // seat 1
    expect(g.turn).toBe(2);
    g = whot.draw(g); // seat 2 cannot play, picks
    g = whot.draw(g); // seat 3 cannot play (a 2 and a 3 on a circle 10)... picks
    expect(g.turn).toBe(0);
  });
  it('the game ends when one player is left: the first out is first, the last one holding cards is last', () => {
    let g = rig([[c(1, 'circle', 7)], [c(3, 'circle', 10)], [c(5, 'square', 5), c(6, 'square', 6)]], FINISH);
    g = whot.play(g, 1);
    expect(g.winner).toBeNull();
    g = whot.play(g, 3);
    expect(g.placed).toEqual([0, 1]);
    expect(g.winner).toBe(0);
    expect(whot.standings(g)).toEqual([0, 1, 2]);
  });
  it('places that do not follow seat order follow the order of going out', () => {
    let g = rig([[c(1, 'circle', 7), c(2, 'square', 1)], [c(3, 'circle', 10)], [c(5, 'square', 5)], [c(7, 'square', 2), c(8, 'square', 3)]], FINISH, { turn: 1 });
    g = whot.play(g, 3); // seat 1 out first
    expect(g.turn).toBe(2);
    g = whot.draw(g); // seat 2 holds a star 5: not playable on circle 10, picks
    g = whot.draw(g); // seat 3
    g = whot.play(g, 1); // seat 0 plays 7, keeps a 1
    expect(g.placed).toEqual([1]);
    expect(g.winner).toBeNull();
    expect(whot.active(g)).toEqual([0, 2, 3]);
  });
  it('an empty market makes players pass; when all of them have, the player on turn puts a card down and the game goes on', () => {
    let g = rig([[c(1, 'circle', 7)], [c(3, 'circle', 10), c(4, 'cross', 13)], [c(5, 'square', 5)], [c(7, 'square', 2)]], FINISH, { market: [] });
    g = whot.play(g, 1);
    expect(g.placed).toEqual([0]);
    g.pile = [g.pile[g.pile.length - 1]!]; // no played cards left below the top one either: nothing to refill from
    g = whot.draw(g); // seat 1 has nothing to pick: it passes
    g = whot.draw(g); // seat 2
    expect(g.winner).toBeNull();
    g = whot.draw(g); // seat 3: everyone still in has passed, so seat 3 must put its card down (its last one: it goes out)
    expect(g.winner).toBeNull();
    expect(g.placed).toEqual([0, 3]);
    expect(whot.active(g)).toEqual([1, 2]);
  });
  it('a player who is placed cannot resign, and a General market skips them', () => {
    let g = rig([[c(1, 'circle', 7)], [c(3, 'circle', 14), c(4, 'cross', 13)], [c(5, 'square', 5), c(6, 'square', 6)], [c(7, 'square', 2), c(8, 'square', 3)]], FINISH);
    g = whot.play(g, 1);
    expect(whot.resign(g, 0)).toBe(g);
    g = whot.play(g, 3); // seat 1 plays the 14: seats 2 and 3 pick one, seat 0 is not dealt anything
    expect(g.hands.map((h) => h.length)).toEqual([0, 1, 3, 3]);
  });
  it('if all but one of the players still in resign, the player who went out first wins', () => {
    let g = rig([[c(1, 'circle', 7)], [c(3, 'circle', 10), c(4, 'cross', 13)], [c(5, 'square', 5), c(6, 'square', 6)]], FINISH);
    g = whot.play(g, 1);
    g = whot.resign(g, 1);
    expect(g.winner).toBe(0);
    expect(whot.standings(g)).toEqual([0, 2, 1]);
  });
  it('if everyone but one resigns before anyone went out, that player wins', () => {
    let g = rig(stuck(4, 6, 8), FINISH);
    g = whot.resign(whot.resign(g, 1), 0);
    expect(g.winner).toBe(2);
    expect(whot.standings(g)).toEqual([2, 0, 1]);
  });
  it('the view shows who is placed', () => {
    const g = whot.play(rig([[c(1, 'circle', 7)], [c(3, 'circle', 10), c(4, 'cross', 13)], [c(5, 'square', 5)]], FINISH), 1);
    expect(whot.viewFor(g, 1)).toMatchObject({ placed: [0], knocked: [], winner: null, standings: null, roundEnd: null });
  });
});

describe('whot modes: knockout rounds', () => {
  /** Three players, seat 0 about to go out, seat 1 holding 9 and seat 2 holding 7. */
  const closeToEnd = () => rig([[c(1, 'circle', 7)], [c(2, 'square', 9)], [c(3, 'square', 7)]], KNOCKOUT);
  it('going out ends the round: the highest hand is knocked out and nobody can play until the next round is dealt', () => {
    const g = whot.play(closeToEnd(), 1);
    expect(g.winner).toBeNull();
    expect(g.knocked).toEqual([1]);
    expect(g.roundEnd).toEqual({ round: 1, winner: 0, eliminated: 1, totals: [0, 9, 7], closed: false });
    expect(whot.playable(g)).toEqual([]);
    expect(() => whot.draw(g)).toThrow();
    expect(() => whot.play(g, 2)).toThrow();
  });
  it('the next round deals six cards to each player still in, and none to the player knocked out', () => {
    const g = whot.nextRound(whot.play(closeToEnd(), 1));
    expect(g.hands.map((h) => h.length)).toEqual([6, 0, 6]);
    expect(g.hands.flat().length + g.market.length + g.pile.length).toBe(54);
    expect(g.round).toBe(2);
    expect(g.roundEnd).toBeNull();
    expect(g.winner).toBeNull();
    expect(whot.isSpecial(whot.topCard(g))).toBe(false);
    expect(g.pick).toBe(0);
    expect(g.want).toBeNull();
    expect(g.last).toBeNull();
  });
  it('the next round starts on the next seat after the one that began the last', () => {
    const one = whot.nextRound(whot.play(closeToEnd(), 1));
    expect(one.turn).toBe(2); // seat 1 was knocked out: the start passes from 0 over 1 to 2
    expect(one.starter).toBe(2);
    const bigger = rig([[c(1, 'circle', 7)], [c(2, 'square', 3)], [c(3, 'square', 9)], [c(4, 'square', 5)]], KNOCKOUT, { starter: 3, turn: 0 });
    const again = whot.nextRound(whot.play(bigger, 1)); // seat 2 holds the most: knocked out
    expect(again.knocked).toEqual([2]);
    expect(again.turn).toBe(0); // after seat 3 comes seat 0
  });
  it('is not dealt twice, and does nothing when no round has ended or the game is over', () => {
    const g = rig([[c(1, 'circle', 7), c(9, 'square', 1)], [c(2, 'square', 9)], [c(3, 'square', 7)]], KNOCKOUT);
    expect(whot.nextRound(g)).toBe(g);
    const dealt = whot.nextRound(whot.play(closeToEnd(), 1));
    expect(whot.nextRound(dealt)).toBe(dealt);
  });
  it('the last two players: the round decides the game, the champion is first and the knocked out follow, latest first', () => {
    let g = whot.nextRound(whot.play(closeToEnd(), 1)); // seats 0 and 2 left; seat 2 starts
    g = { ...g, hands: [[c(1, 'circle', 7), c(9, 'square', 6)], [], [c(3, 'circle', 9)]], pile: [TOP], market: [], turn: 2, want: null };
    g = whot.play(g, 3);
    expect(g.winner).toBe(2);
    expect(g.knocked).toEqual([1, 0]);
    expect(g.roundEnd).toMatchObject({ round: 2, winner: 2, eliminated: 0 });
    expect(whot.standings(g)).toEqual([2, 0, 1]);
    expect(whot.viewFor(g, 0).standings).toEqual([2, 0, 1]);
  });
  it('a closed market ends the round: the lowest hand wins it and the highest is knocked out', () => {
    const g = whot.draw(rig([[c(1, 'cross', 9)], [c(2, 'square', 2)], [c(3, 'square', 7)]], KNOCKOUT, { market: [] }));
    expect(g.winner).toBeNull();
    expect(g.roundEnd).toEqual({ round: 1, winner: 1, eliminated: 0, totals: [9, 2, 7], closed: true });
    expect(g.knocked).toEqual([0]);
    expect(g.last).toMatchObject({ kind: 'draw', n: 0 });
  });
  it('a tie for the highest hand knocks out the player with more cards, and a draw from the seed settles the rest', () => {
    const more = whot.play(rig([[c(1, 'circle', 7)], [c(2, 'square', 3), c(3, 'square', 3), c(4, 'square', 3)], [c(5, 'square', 9)]], KNOCKOUT), 1);
    expect(more.knocked).toEqual([1]); // 9 and 9: three cards against one
    const tied = () => whot.play(rig([[c(1, 'circle', 7)], [c(2, 'square', 9)], [c(3, 'cross', 9)]], KNOCKOUT), 1);
    expect(tied().knocked).toEqual(tied().knocked);
    expect([1, 2]).toContain(tied().knocked![0]);
    const seen = new Set<number>();
    for (let seed = 1; seed < 60 && seen.size < 2; seed++) seen.add(whot.play(rig([[c(1, 'circle', 7)], [c(2, 'square', 9)], [c(3, 'cross', 9)]], KNOCKOUT, { seed }), 1).knocked![0]!);
    expect(seen.size).toBe(2); // not always the same seat
  });
  it('the round winner is never the one knocked out, even when everyone holds the same', () => {
    for (let seed = 1; seed < 30; seed++) {
      const g = whot.draw(rig([[c(1, 'square', 4)], [c(2, 'cross', 4)], [c(3, 'square', 4)]], KNOCKOUT, { market: [], seed }));
      expect(g.knocked![0]).not.toBe(g.roundEnd!.winner); // a tie in total and cards is settled by the seeded pick
    }
  });
  it('resigning in a round: play goes on with the players left, and the last one standing is the champion', () => {
    let g = rig([[c(1, 'circle', 7), c(9, 'square', 1)], [c(2, 'square', 9)], [c(3, 'square', 7)]], KNOCKOUT);
    g = whot.resign(g, 1);
    expect(g.winner).toBeNull();
    expect(whot.active(g)).toEqual([0, 2]);
    g = whot.play(g, 1);
    g = whot.draw(g); // seat 2 cannot play
    g = whot.draw(g); // seat 0 holds a 1 on the 7: it can play, but picking is fine too
    expect(g.winner).toBeNull();
    g = whot.resign(g, 2);
    expect(g.winner).toBe(0);
    expect(whot.standings(g)).toEqual([0, 2, 1]); // the first to leave is last
  });
  it('a player knocked out cannot resign; a resignation between rounds still counts', () => {
    const g = whot.play(closeToEnd(), 1);
    expect(whot.resign(g, 1)).toBe(g);
    const left = whot.resign(g, 2);
    expect(left.winner).toBe(0);
    expect(whot.standings(left)).toEqual([0, 1, 2]); // knocked out in round 1, then the one who left
  });
  it('the view shows the round, who is knocked out and, between rounds, every hand', () => {
    const g = whot.play(closeToEnd(), 1);
    const v = whot.viewFor(g, 2);
    expect(v).toMatchObject({ round: 1, knocked: [1], winner: null, standings: null });
    expect(v.roundEnd).toMatchObject({ winner: 0, eliminated: 1 });
    expect(v.hands).toEqual(g.hands);
    expect(whot.canPlayView(v, c(3, 'square', 7))).toBe(false);
    const dealt = whot.viewFor(whot.nextRound(g), 2);
    expect(dealt.round).toBe(2);
    expect(dealt.hands).toBeNull();
    expect(dealt.roundEnd).toBeNull();
  });
});

describe('whot modes: whole games with bots', () => {
  const levels: BotLevel[] = ['cautious', 'balanced', 'aggressive'];
  const play = (g0: whot.Whot, level: BotLevel): { g: whot.Whot; rounds: number } => {
    let g = g0; let rounds = 1;
    for (let step = 0; step < 20000 && g.winner === null; step++) {
      if (g.roundEnd) { g = whot.nextRound(g); rounds++; continue; }
      const a = whot.botPick(g, level);
      g = whot.reduce(g, a);
    }
    return { g, rounds };
  };
  const permutation = (order: number[], n: number) => expect([...order].sort()).toEqual(Array.from({ length: n }, (_, i) => i));

  for (const players of [3, 4]) {
    for (const level of levels) {
      it(`knockout with ${players} players (${level}): one player is knocked out each round, the last one standing wins`, () => {
        for (let seed = 1; seed <= 12; seed++) {
          const { g, rounds } = play(whot.newGame(players, seed, KNOCKOUT), level);
          expect(g.winner, `seed ${seed}`).not.toBeNull();
          expect(rounds).toBe(players - 1);
          expect(g.knocked).toHaveLength(players - 1);
          expect(g.knocked).not.toContain(g.winner);
          const places = whot.standings(g);
          permutation(places, players);
          expect(places[0]).toBe(g.winner);
          expect(places.slice(1)).toEqual([...g.knocked!].reverse());
        }
      });
      it(`finish order with ${players} players (${level}): everyone gets a place and the first to go out wins`, () => {
        for (let seed = 1; seed <= 12; seed++) {
          const { g } = play(whot.newGame(players, seed, FINISH), level);
          expect(g.winner, `seed ${seed}`).not.toBeNull();
          const places = whot.standings(g);
          permutation(places, players);
          expect(places[0]).toBe(g.winner);
          // everyone who went out keeps the order they went out in; those still holding cards come after
          const out = g.placed ?? [];
          expect(places.slice(0, out.length)).toEqual(out);
          expect(g.winner).toBe(out[0] ?? g.winner); // a closed market with nobody out: the lowest hand
        }
      });
      it(`classic with ${players} players (${level}): the places are a full ranking with the winner first`, () => {
        for (let seed = 1; seed <= 6; seed++) {
          const { g } = play(whot.newGame(players, seed), level);
          const places = whot.standings(g);
          permutation(places, players);
          expect(places[0]).toBe(g.winner);
        }
      });
    }
  }
});
