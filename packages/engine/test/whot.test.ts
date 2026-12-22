import { describe, expect, it } from 'vitest';
import { whot } from '../src';
import type { BotLevel } from '../src';

const c = (id: number, shape: whot.Card['shape'], n: number): whot.Card => ({ id, shape, n });
/** A game with set hands and a set top card, for rule tests. */
const rig = (hands: whot.Card[][], top: whot.Card, extra: Partial<whot.Whot> = {}): whot.Whot => {
  const g = whot.newGame(hands.length, 7);
  return { ...g, hands, pile: [top], market: Array.from({ length: 20 }, (_, i) => c(100 + i, 'star', 3)), turn: 0, want: null, pick: 0, pickN: null, ...extra };
};

describe('whot deck and deal', () => {
  it('has the 54 cards of a Whot deck', () => {
    const d = whot.buildDeck();
    expect(d).toHaveLength(54);
    expect(new Set(d.map((x) => x.id)).size).toBe(54);
    expect(d.filter((x) => x.shape === 'whot')).toHaveLength(5);
    expect(d.filter((x) => x.shape === 'star')).toHaveLength(7);
    expect(d.filter((x) => x.shape === 'circle')).toHaveLength(12);
  });
  it('deals six each and starts on a plain card, the same for the same seed', () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = whot.newGame(4, seed);
      expect(g.hands.map((h) => h.length)).toEqual([6, 6, 6, 6]);
      expect(whot.isSpecial(whot.topCard(g))).toBe(false);
      expect(g.hands.flat().length + g.market.length + g.pile.length).toBe(54);
    }
    expect(whot.newGame(3, 5)).toEqual(whot.newGame(3, 5));
    expect(() => whot.newGame(1)).toThrow();
  });
});

describe('whot rules', () => {
  it('plays a matching shape or number, not anything else', () => {
    const g = rig([[c(1, 'circle', 4), c(2, 'cross', 9), c(3, 'cross', 4), c(4, 'star', 7)], [c(5, 'star', 1)]], c(50, 'circle', 10));
    expect(whot.playable(g).map((x) => x.id)).toEqual([1]);
    expect(() => whot.play(g, 2)).toThrow();
    const h = whot.play(g, 1);
    expect(h.turn).toBe(1);
    expect(whot.topCard(h).id).toBe(1);
  });
  it('lets Whot be played on anything and makes the next player follow the shape asked for', () => {
    const g = rig([[c(1, 'whot', 20), c(2, 'cross', 9)], [c(3, 'star', 7), c(4, 'square', 3)]], c(50, 'circle', 10));
    const h = whot.play(g, 1, 'square');
    expect(h.want).toBe('square');
    expect(whot.playable(h).map((x) => x.id)).toEqual([4]);
    const i = whot.play(h, 4);
    expect(i.want).toBeNull();
  });
  it('Hold on: the same player plays again', () => {
    const g = rig([[c(1, 'circle', 1), c(2, 'circle', 4)], [c(3, 'star', 7)]], c(50, 'circle', 10));
    expect(whot.play(g, 1).turn).toBe(0);
  });
  it('Suspension: the next player misses a turn (and with two players you go again)', () => {
    const g3 = rig([[c(1, 'circle', 8), c(2, 'circle', 4)], [c(3, 'star', 7)], [c(4, 'star', 7)]], c(50, 'circle', 10));
    expect(whot.play(g3, 1).turn).toBe(2);
    const g2 = rig([[c(1, 'circle', 8), c(2, 'circle', 4)], [c(3, 'star', 7)]], c(50, 'circle', 10));
    expect(whot.play(g2, 1).turn).toBe(0);
  });
  it('Pick two: the next player picks two, or passes it on with another 2 (then 4 are owed)', () => {
    const g = rig([[c(1, 'circle', 2), c(2, 'circle', 4)], [c(3, 'star', 2), c(4, 'circle', 9)], [c(5, 'star', 7)]], c(50, 'circle', 10));
    const h = whot.play(g, 1);
    expect(h.pick).toBe(2);
    expect(whot.playable(h).map((x) => x.id)).toEqual([3]); // a plain circle does not defend
    const passed = whot.play(h, 3);
    expect(passed.pick).toBe(4);
    expect(passed.turn).toBe(2);
    const took = whot.draw(passed);
    expect(took.hands[2]).toHaveLength(5);
    expect(took.pick).toBe(0);
    expect(took.turn).toBe(0);
    expect(took.last?.kind).toBe('penalty');
    const direct = whot.draw(h);
    expect(direct.hands[1]).toHaveLength(4);
  });
  it('Pick three: only a 5 answers it (it defends, never passes on), and Whot does not', () => {
    const g = rig([[c(1, 'circle', 5), c(2, 'circle', 4)], [c(3, 'whot', 20), c(4, 'star', 2), c(5, 'square', 5)]], c(50, 'circle', 10));
    const h = whot.play(g, 1);
    expect(h.pick).toBe(3);
    expect(whot.playable(h).map((x) => x.id)).toEqual([5]);
    expect(whot.play(h, 5).pick).toBe(0);
  });
  it('Pick two: only another 2 passes it on, and Whot does not', () => {
    const g = rig([[c(1, 'circle', 2), c(2, 'circle', 4)], [c(3, 'whot', 20), c(4, 'star', 2), c(5, 'square', 5)]], c(50, 'circle', 10));
    const h = whot.play(g, 1);
    expect(h.pick).toBe(2);
    expect(whot.playable(h).map((x) => x.id)).toEqual([4]);
  });
  it('General market: everyone else picks one and you play again', () => {
    const g = rig([[c(1, 'circle', 14), c(2, 'circle', 4)], [c(3, 'star', 7)], [c(4, 'star', 7)]], c(50, 'circle', 10));
    const h = whot.play(g, 1);
    expect(h.hands.map((x) => x.length)).toEqual([1, 2, 2]);
    expect(h.turn).toBe(0);
  });
  it('picking one card when nothing is owed passes the turn', () => {
    const g = rig([[c(1, 'cross', 4)], [c(3, 'star', 7)]], c(50, 'circle', 10));
    const h = whot.draw(g);
    expect(h.hands[0]).toHaveLength(2);
    expect(h.turn).toBe(1);
  });
  it('the player who empties their hand wins, and nothing more can be played', () => {
    const g = rig([[c(1, 'circle', 4)], [c(3, 'star', 7)]], c(50, 'circle', 10));
    const h = whot.play(g, 1);
    expect(h.winner).toBe(0);
    expect(whot.playable(h)).toEqual([]);
    expect(() => whot.draw(h)).toThrow();
  });
  it('closes the game when someone must pick from an empty market: the lowest hand wins', () => {
    const g = rig([[c(1, 'cross', 4), c(2, 'cross', 9)], [c(3, 'square', 7), c(4, 'square', 3)]], c(50, 'circle', 10), { market: [] });
    const h = whot.draw(g);
    expect(h.winner).toBe(1);
    expect(whot.playable(h)).toEqual([]);
  });
});

describe('whot resign and views', () => {
  it('a player who resigns is skipped, their cards go back, and the last one left wins', () => {
    const g = rig([[c(1, 'circle', 4)], [c(2, 'star', 7), c(3, 'star', 3)], [c(4, 'cross', 7)]], c(50, 'circle', 10), { turn: 1 });
    const h = whot.resign(g, 1);
    expect(h.out).toEqual([false, true, false]);
    expect(h.hands[1]).toEqual([]);
    expect(h.market.length).toBe(g.market.length + 2);
    expect(h.turn).toBe(2);
    expect(whot.active(h)).toEqual([0, 2]);
    // Seat 2 plays a Suspension-free card; the turn goes back to seat 0, never to the one who left.
    const i = whot.draw(h);
    expect(i.turn).toBe(0);
    expect(whot.resign(i, 2).winner).toBe(0);
    expect(whot.resign(h, 1)).toBe(h);
  });
  it('resigning when it is not your turn leaves the pick on the player who owes it', () => {
    const g = rig([[c(1, 'circle', 4)], [c(2, 'star', 2)], [c(4, 'cross', 7)]], c(50, 'circle', 10), { turn: 1, pick: 2, pickN: 2 });
    const h = whot.resign(g, 2);
    expect(h.turn).toBe(1);
    expect(h.pick).toBe(2);
  });
  it('skips seats that left for suspension, general market and a blocked game', () => {
    const g = rig([[c(1, 'circle', 8), c(2, 'circle', 4)], [c(3, 'star', 7)], [c(4, 'star', 7)]], c(50, 'circle', 10), { out: [false, true, false] });
    expect(whot.play(g, 1).turn).toBe(0); // the next player is 2, who is suspended; so back to 0
    const m = rig([[c(1, 'circle', 14), c(2, 'circle', 4)], [], [c(4, 'star', 7)]], c(50, 'circle', 10), { out: [false, true, false] });
    expect(whot.play(m, 1).hands.map((x) => x.length)).toEqual([1, 0, 2]);
  });
  it('shows a player their own cards and only counts for the rest, and everything once it is over', () => {
    const g = rig([[c(1, 'circle', 4), c(2, 'star', 1)], [c(3, 'star', 7)]], c(50, 'circle', 10));
    const v = whot.viewFor(g, 1);
    expect(v.hand.map((x) => x.id)).toEqual([3]);
    expect(v.counts).toEqual([2, 1]);
    expect(v.hands).toBeNull();
    expect(JSON.stringify(v)).not.toContain('"id":1,');
    expect(v.marketN).toBe(20);
    expect(JSON.stringify(v)).not.toContain('"market"');
    expect(whot.viewFor(g, -1).hand).toEqual([]);
    expect(whot.canPlayView(v, c(9, 'circle', 3))).toBe(true);
    expect(whot.canPlayView(v, c(9, 'star', 3))).toBe(false);
    const done = whot.play(rig([[c(1, 'circle', 4)], [c(3, 'star', 7)]], c(50, 'circle', 10)), 1);
    expect(whot.viewFor(done, 1).hands).toHaveLength(2);
  });
});

describe('whot bots', () => {
  for (const level of ['cautious', 'balanced', 'aggressive'] as BotLevel[]) {
    for (const players of [2, 3, 4]) {
      it(`${level} bots finish ${players}-player games with legal moves only`, () => {
        for (let seed = 1; seed <= 25; seed++) {
          let g = whot.newGame(players, seed);
          let moves = 0;
          while (g.winner === null) {
            const a = whot.botPick(g, level);
            if (a.type === 'play') expect(whot.playable(g).some((x) => x.id === a.card)).toBe(true);
            g = whot.reduce(g, a);
            expect(g.hands.flat().length + g.market.length + g.pile.length).toBe(54);
            if (++moves > 3000) throw new Error(`stalled: seed ${seed}`);
          }
          expect(g.winner).toBeGreaterThanOrEqual(0);
        }
      });
    }
  }
});

describe('house rules', () => {
  /** Seat 0 has played a 2 or a 5 and seat 1 owes the pile and holds the same number. */
  const facing = (n: 2 | 5, rules?: whot.WhotRules) => {
    const g = whot.newGame(2, 3, rules);
    g.hands[0] = [{ id: 900, shape: 'circle', n }, { id: 901, shape: 'cross', n: 3 }];
    g.hands[1] = [{ id: 902, shape: 'star', n }, { id: 903, shape: 'cross', n: 3 }];
    g.pile = [{ id: 904, shape: 'circle', n: 4 }];
    return whot.play(g, 900);
  };
  it('classic: a 2 can be passed on and the pile grows, a 5 defends Pick three instead', () => {
    const g = facing(2);
    expect(g.pick).toBe(2);
    expect(whot.canPlay(g, g.hands[1]![0]!)).toBe(true);
    const h = whot.play(g, 902);
    expect(h.pick).toBe(4);
    expect(h.turn).toBe(0);
    const five = whot.play(facing(5), 902);
    expect(five.pick).toBe(0); // defended, not passed on
    expect(five.last?.kind).toBe('defend');
  });
  it('passOn off: nothing can be played on a pick, the player picks the lot', () => {
    for (const n of [2, 5] as const) {
      const g = facing(n, { passOn: false, defend3: false, replenish: false, lastCard: false });
      expect(whot.playable(g)).toEqual([]);
      const h = whot.draw(g);
      expect(h.hands[1]).toHaveLength(2 + (n === 2 ? 2 : 3));
    }
  });
  it('Pick three is never passed on: a 5 cannot answer it unless defend3 is on, a 2 still passes Pick two', () => {
    const classic = facing(5, { passOn: true, defend3: false, replenish: false, lastCard: false });
    expect(whot.playable(classic)).toEqual([]);
    expect(whot.draw(classic).hands[1]).toHaveLength(2 + 3);
    expect(whot.playable(facing(2, { passOn: true, defend3: true, replenish: false, lastCard: false })).map((c) => c.id)).toEqual([902]);
  });
  it('defend3: a 5 on Pick three cancels it and nobody picks; a 2 still passes on', () => {
    const g = facing(5, { passOn: true, defend3: true, replenish: false, lastCard: false });
    const h = whot.play(g, 902);
    expect(h.pick).toBe(0);
    expect(h.pickN).toBeNull();
    expect(h.turn).toBe(0);
    expect(h.last?.kind).toBe('defend');
    expect(h.hands[0]).toHaveLength(1); // seat 0 picked nothing
    const two = facing(2, { passOn: true, defend3: true, replenish: false, lastCard: false });
    expect(whot.play(two, 902).pick).toBe(4);
  });
  it('defend3 with passOn off: the 5 defends, a 2 can only be picked', () => {
    const g = facing(5, { passOn: false, defend3: true, replenish: false, lastCard: false });
    expect(whot.playable(g).map((c) => c.id)).toEqual([902]);
    expect(whot.playable(facing(2, { passOn: false, defend3: true, replenish: false, lastCard: false }))).toEqual([]);
  });
  it('the rules are kept in the game and in each player’s view, and older saves play the classic game', () => {
    const g = whot.newGame(2, 1, { passOn: false, defend3: true, replenish: false, lastCard: false });
    expect(whot.viewFor(g, 0).rules).toEqual({ passOn: false, defend3: true, replenish: false, lastCard: false });
    const old = { ...whot.newGame(2, 1) } as Record<string, unknown>; delete old.rules;
    expect(whot.viewFor(old as never, 0).rules).toEqual({ passOn: true, defend3: true, replenish: false, lastCard: false });
    expect(whot.cleanRules({ passOn: 'no', defend3: 1 })).toEqual({ passOn: true, defend3: true, replenish: false, lastCard: false });
  });
});

describe('whot: a special card as the last card', () => {
  const top = c(1, 'circle', 4);
  it('can be played, but does not win: the player picks one card from the market and holds it', () => {
    for (const card of [c(2, 'circle', 1), c(3, 'circle', 2), c(8, 'circle', 5), c(4, 'circle', 8), c(5, 'circle', 14), c(6, 'whot', 20)]) {
      const g = rig([[card], [c(7, 'cross', 3)]], top);
      expect(whot.playable(g)).toHaveLength(1);
      expect(whot.canPlayView(whot.viewFor(g, 0), card)).toBe(true);
      const h = whot.play(g, card.id, 'cross');
      expect(h.winner).toBeNull();
      expect(h.hands[0]).toHaveLength(1);
      expect(h.last).toMatchObject({ seat: 0, extra: 1 });
      expect(h.market.length).toBeLessThan(20); // the extra card (and any general-market picks) left it
    }
  });
  it('a plain last card still wins, with no extra pick', () => {
    const plain = rig([[c(2, 'circle', 7)], [c(7, 'cross', 3)]], top);
    const h = whot.play(plain, 2);
    expect(h.winner).toBe(0);
    expect(h.last?.extra).toBeUndefined();
  });
  it('the special effect still applies after the extra pick (Hold on: the same player plays again)', () => {
    const g = rig([[c(2, 'circle', 1)], [c(7, 'cross', 3)]], top);
    const h = whot.play(g, 2);
    expect(h.turn).toBe(0);
    expect(h.hands[0]).toHaveLength(1);
  });
  it('Pick two passes the pick to the next player', () => {
    const g = rig([[c(3, 'circle', 2)], [c(7, 'cross', 3)]], top);
    const h = whot.play(g, 3);
    expect(h.turn).toBe(1);
    expect(h.pick).toBeGreaterThan(0);
  });
  it('with an empty market the player is given a random played card instead, and does not win', () => {
    const g = rig([[c(2, 'circle', 8)], [c(7, 'cross', 3)]], top, { market: [], pile: [c(60, 'cross', 9), c(61, 'square', 6), top] });
    const h = whot.play(g, 2);
    expect(h.winner).toBeNull();
    expect(h.hands[0]).toHaveLength(1);
    expect([60, 61]).toContain(h.hands[0]![0]!.id);
    expect(h.last?.extra).toBe(1);
    expect(h.hands.flat().length + h.market.length + h.pile.length).toBe(2 + 3);
    expect(whot.topCard(h).id).toBe(2);
  });
  it('is fine while other cards remain', () => {
    const g = rig([[c(2, 'circle', 8), c(3, 'circle', 7)], [c(7, 'cross', 3), c(8, 'cross', 4)]], top);
    expect(whot.playable(g)).toHaveLength(2);
    const after = whot.play(g, 2);
    expect(after.winner).toBeNull();
    expect(after.hands[0]).toHaveLength(1);
    expect(after.last?.extra).toBeUndefined();
  });
});

describe('whot: stars count double', () => {
  it('a card is worth its number, a star twice that, and Whot 20', () => {
    expect(whot.cardValue(c(1, 'star', 5))).toBe(10);
    expect(whot.cardValue(c(2, 'circle', 5))).toBe(5);
    expect(whot.cardValue(c(3, 'whot', 20))).toBe(20);
    expect(whot.score([c(1, 'star', 5), c(2, 'circle', 5)])).toBe(15);
  });
  it('a closed market goes to the lower total, counting stars double', () => {
    // seat 0: 9 + 4 = 13; seat 1: star 7 + star 3 = 20
    const g = rig([[c(1, 'cross', 4), c(2, 'cross', 9)], [c(3, 'star', 7), c(4, 'star', 3)]], c(50, 'circle', 10), { market: [] });
    expect(whot.draw(g).winner).toBe(0);
    // seat 1: star 2 + star 3 = 10 beats 13
    const h = rig([[c(1, 'cross', 4), c(2, 'cross', 9)], [c(3, 'star', 2), c(4, 'star', 3)]], c(50, 'circle', 10), { market: [] });
    expect(whot.draw(h).winner).toBe(1);
  });
});

describe('whot: replenishing the market', () => {
  const rules = { ...whot.CLASSIC, replenish: true, lastCard: false };
  const spent = (extra: Partial<whot.Whot> = {}) => rig([[c(1, 'circle', 3), c(2, 'cross', 7)], [c(3, 'star', 3), c(4, 'star', 2)]], c(50, 'circle', 4), { market: [], pile: [c(10, 'circle', 5), c(11, 'cross', 10), c(12, 'square', 13), c(50, 'circle', 4)], ...extra });
  it('off: an empty market closes the game', () => {
    expect(whot.draw(spent()).winner).not.toBeNull();
  });
  it('on: the played cards, but the top one, go back into the market and the game goes on', () => {
    const g = whot.draw(spent({ rules }));
    expect(g.winner).toBeNull();
    expect(g.hands[0]).toHaveLength(3);
    expect(g.market).toHaveLength(2);
    expect(whot.topCard(g).id).toBe(50);
    expect(g.pile).toHaveLength(1);
    expect(g.hands.flat().length + g.market.length + g.pile.length).toBe(4 + 4);
  });
  it('on: a pick owed is paid from the refilled market', () => {
    const g = whot.draw(spent({ rules, pick: 3, pickN: 2 }));
    expect(g.hands[0]).toHaveLength(5);
    expect(g.market).toHaveLength(0);
  });
  it('on, with every card in a hand: the market closes and the lowest hand wins', () => {
    const g = whot.draw(spent({ rules, pile: [c(50, 'circle', 4)] }));
    expect(g.winner).not.toBeNull(); // 10 against 10 with two cards each: the seeded pick, and standings agree
    expect(whot.standings(g)[0]).toBe(g.winner);
    expect(g.hands[0]).toHaveLength(2);
    const owing = whot.draw(spent({ rules, market: [c(100, 'star', 3)], pile: [c(50, 'circle', 4)], pick: 3, pickN: 2 }));
    expect(owing.winner).not.toBeNull();
    expect(owing.hands[0]).toHaveLength(2);
  });
  it('on: after the second refill the market closes instead of refilling again', () => {
    expect(whot.draw(spent({ rules, refills: whot.REFILLS_MAX - 1 })).refills).toBe(whot.REFILLS_MAX);
    expect(whot.draw(spent({ rules, refills: whot.REFILLS_MAX })).winner).not.toBeNull();
  });
  it('on: a General market short of cards takes them from the played pile and the game goes on', () => {
    const g = rig([[c(1, 'circle', 14), c(2, 'cross', 7)], [c(3, 'star', 3)], [c(6, 'star', 1)]], c(50, 'circle', 4), { rules, market: [c(100, 'star', 3)], pile: [c(50, 'circle', 4)] });
    const after = whot.play(g, 1);
    expect(after.winner).toBeNull();
    expect(after.hands.map((h) => h.length)).toEqual([1, 2, 2]); // the market's one card, then the card under the 14
    const bare = rig([[c(1, 'circle', 14), c(2, 'cross', 7)], [c(3, 'star', 3)], [c(6, 'star', 1)]], c(50, 'circle', 4), { rules, market: [], pile: [c(1, 'circle', 14)] });
    expect(whot.draw(bare).winner).not.toBeNull(); // nothing left anywhere
  });
});

describe('whot: the market closes when a player has to pick more than is left', () => {
  const hands = () => [[c(1, 'circle', 3), c(2, 'cross', 7)], [c(3, 'star', 3), c(4, 'star', 2), c(5, 'star', 7)]];
  const top = c(50, 'circle', 4);
  it('owing more than the market holds: the game ends, nobody picks, the lowest hand wins', () => {
    const g = whot.draw(rig(hands(), top, { market: [c(100, 'star', 3)], pick: 3, pickN: 2 }));
    expect(g.winner).toBe(0);
    expect(g.hands[0]).toHaveLength(2);
    expect(g.market).toHaveLength(1);
  });
  it('one card to pick and none left: the game ends', () => {
    expect(whot.draw(rig(hands(), top, { market: [] })).winner).toBe(0);
  });
  it('a General market that the market cannot cover ends the game before anyone picks', () => {
    const g = rig([[c(1, 'circle', 14), c(2, 'cross', 7)], hands()[1]!, [c(6, 'star', 1), c(7, 'star', 5)]], top, { market: [c(100, 'star', 3)] });
    const end = whot.play(g, 1);
    expect(end.winner).not.toBeNull();
    expect(end.hands.map((h) => h.length)).toEqual([1, 3, 2]);
  });
  it('a General market the market can cover is dealt as usual', () => {
    const g = rig([[c(1, 'circle', 14), c(2, 'cross', 7)], hands()[1]!], top, { market: [c(100, 'star', 3)] });
    const after = whot.play(g, 1);
    expect(after.winner).toBeNull();
    expect(after.hands[1]).toHaveLength(4);
  });
});

describe('whot: a tie when the market closes', () => {
  const top = c(50, 'circle', 4);
  const closed = (hands: whot.Card[][], seed = 1) => whot.draw(rig(hands, top, { market: [], seed }));
  it('goes to the player with fewer cards', () => {
    // 6 each, but seat 0 needs two cards for it and seat 1 one
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = closed([[c(1, 'circle', 3), c(2, 'cross', 3)], [c(3, 'square', 6)], [c(4, 'star', 7), c(5, 'star', 8)]], seed);
      expect(g.winner).toBe(1);
      expect(whot.standings(g)[0]).toBe(1);
    }
  });
  it('is then drawn from the seed: the same every time, and not always the first seat', () => {
    const hands = () => [[c(1, 'circle', 3), c(2, 'cross', 7)], [c(3, 'square', 3), c(4, 'square', 7)], [c(5, 'circle', 10)]];
    const winners = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((seed) => { const g = closed(hands().slice(0, 2), seed); expect(whot.standings(g)[0]).toBe(g.winner); expect(closed(hands().slice(0, 2), seed).winner).toBe(g.winner); return g.winner; });
    expect(new Set(winners)).toEqual(new Set([0, 1]));
  });
  it('places the others by the same order', () => {
    const g = closed([[c(1, 'circle', 3)], [c(2, 'cross', 2), c(3, 'cross', 1)], [c(4, 'square', 3)]], 5);
    expect(whot.standings(g)).toHaveLength(3);
    expect(whot.standings(g)[0]).toBe(g.winner);
  });
});
