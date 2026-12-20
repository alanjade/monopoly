// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import WhotGame from '@/components/WhotGame';
import { houseRuleLines, ruleLines, whotStatus } from '@/components/WhotTable';
import { makeT } from '@/lib/i18n';
import type { Lang } from '@/lib/settings';
import type { WhotRules, WhotView } from '@/lib/whot';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); window.localStorage.clear(); });

const t = makeT('en');
const rules = (over: Partial<WhotRules>): WhotRules => ({ passOn: true, defend3: true, replenish: false, lastCard: false, ...over });
const owed = (r: WhotRules, pickN: number, pick: number): WhotView => ({ winner: null, roundEnd: null, seat: 0, turn: 0, pick, pickN, rules: r, placed: [], knocked: [] } as unknown as WhotView);

describe('"pass on" is only shown when the rule is on', () => {
  it('the rules list offers passing on a 2 in the classic game', () => {
    expect(ruleLines()).toContain('whot.r.pick2');
    expect(ruleLines()).not.toContain('whot.r.pick2NoPass');
    expect(t('whot.r.pick2')).toMatch(/pass it on/);
  });

  it('with the rule off, the Pick two line does not offer it, and the house rule line says so', () => {
    const lines = ruleLines(rules({ passOn: false }));
    expect(lines).toContain('whot.r.pick2NoPass');
    expect(lines).not.toContain('whot.r.pick2');
    expect(lines).toContain('whot.r.noPass');
    expect(lines.map((k) => t(k)).join(' ')).not.toMatch(/to pass it on/);
    expect(t('whot.r.pick2NoPass')).toBe('2 Pick two: the next player picks two cards.');
  });

  it('only the differences from the classic game are listed as house rules, as before', () => {
    expect(houseRuleLines(rules({ passOn: false }))).toEqual(['whot.r.noPass']);
    expect(houseRuleLines(rules({}))).toEqual([]);
  });

  it('when you owe cards: a 2 can be passed on when the rule is on, and a 5 defends Pick three', () => {
    const names = ['Tunde', 'Bisi'];
    expect(whotStatus(owed(rules({}), 2, 2), names, t, true)).toBe('Play a 2 to pass it on, or pick 2 cards');
    expect(whotStatus(owed(rules({}), 5, 3), names, t, true)).toBe('Play a 5 to defend, or pick 3 cards');
    expect(whotStatus(owed(rules({ passOn: false }), 2, 2), names, t, true)).toBe('Pick 2 cards');
    expect(whotStatus(owed(rules({ passOn: false }), 5, 3), names, t, true)).toBe('Play a 5 to defend, or pick 3 cards');
    expect(whotStatus(owed(rules({ defend3: false }), 5, 3), names, t, true)).toBe('Pick 3 cards');
  });

  it('a 5 defends Pick three even with "pass on" off, and says so, but a 2 cannot be played on a 2', () => {
    const r = rules({ passOn: false, defend3: true });
    expect(whotStatus(owed(r, 5, 3), ['Tunde', 'Bisi'], t, true)).toBe('Play a 5 to defend, or pick 3 cards');
    expect(whotStatus(owed(r, 2, 2), ['Tunde', 'Bisi'], t, true)).toBe('Pick 2 cards');
  });

  it('an ordinary turn is unchanged, and so is the line for someone else’s turn', () => {
    expect(whotStatus(owed(rules({ passOn: false }), null as never, 0), ['Tunde', 'Bisi'], t, true)).toBe('Your turn: play a card or pick from the market');
    expect(whotStatus(owed(rules({ passOn: false }), 2, 2), ['Tunde', 'Bisi'], t, false)).toBe('Tunde is thinking…');
  });

  it('every language has the two new texts, with no pass-on wording copied in from the old line', () => {
    for (const lang of ['en', 'pcm', 'yo', 'ig', 'ha'] as Lang[]) {
      const tt = makeT(lang);
      expect(tt('whot.pickOwedNoPass', { n: 3 })).toContain('3');
      expect(tt('whot.r.pick2NoPass')).not.toBe(tt('whot.r.pick2'));
      expect(tt('whot.r.pick2NoPass').length).toBeLessThan(tt('whot.r.pick2').length);
      expect(tt('whot.pickOwedNoPass', { n: 3 }).length).toBeLessThan(tt('whot.pickOwed', { num: 2, n: 3 }).length);
    }
  });
});

describe('the setup screen', () => {
  it('shows the pass-on wording with the rule on, and drops it as soon as the rule is switched off', () => {
    render(<WhotGame />);
    expect(screen.getByText(/or plays a 2 to pass it on/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pass on Pick two' }));
    expect(screen.queryByText(/or plays a 2 to pass it on/)).toBeNull();
    expect(screen.getByText('2 Pick two: the next player picks two cards.')).toBeTruthy();
    expect(screen.getByText(/cannot be passed on/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pass on Pick two' }));
    expect(screen.getByText(/or plays a 2 to pass it on/)).toBeTruthy();
  });
});
