// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOARD, createGame } from '@lagos/engine';
import type { GameState } from '@lagos/engine';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { Board } from '@/components/Board';
import { EventCard } from '@/components/EventCard';
import { detectEvent } from '@/lib/events';
import { makeT } from '@/lib/i18n';
import { levelText } from '@/lib/property';
import { DEFAULT_SETTINGS, saveSettings } from '@/lib/settings';
import type { Lang } from '@/lib/settings';

const OTHER: Lang[] = ['pcm', 'yo', 'ig', 'ha'];
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const props = (): GameState => {
  const s = createGame(['Tunde', 'Amaka'], 4);
  const [a, b, c] = BOARD.filter((q) => q.kind === 'prop').map((q) => q.i);
  s.holdings[a!] = { owner: 0, houses: 3, mortgaged: false };
  s.holdings[b!] = { owner: 0, houses: 0, mortgaged: true };
  s.holdings[c!] = { owner: 1, houses: 5, mortgaged: false };
  return s;
};
const label = () => document.querySelector('svg[role="img"]')!.getAttribute('aria-label')!;

describe('board labels', () => {
  it('English reads as it always did', () => {
    const s = props();
    render(<Board state={s} colors={['#000', '#111']} active={0} detailed />);
    const [a, b, c] = BOARD.filter((q) => q.kind === 'prop');
    expect(label()).toBe(`Game board. Tunde is on GO, ₦1,500 cash, owns ${a!.name}, 3 houses; ${b!.name} mortgaged. Amaka is on GO, ₦1,500 cash, owns ${c!.name}, hotel.`);
    cleanup();
    render(<Board state={createGame(['Tunde', 'Amaka'], 4)} colors={['#000', '#111']} active={0} detailed />);
    expect(label()).toContain('owns nothing');
    cleanup();
    render(<Board state={s} colors={['#000', '#111']} active={0} />);
    expect(label()).toBe('Game board. Tunde is on GO. Amaka is on GO.');
  });

  it.each(OTHER)('%s: who is where, who owns what and the cash are in the player’s language', (lang) => {
    saveSettings({ ...DEFAULT_SETTINGS, language: lang });
    const t = makeT(lang);
    const s = props();
    const [a, b, c] = BOARD.filter((q) => q.kind === 'prop');
    render(<Board state={s} colors={['#000', '#111']} active={0} detailed />);
    const text = label();
    expect(text).toContain(t('board.on', { name: 'Tunde', square: 'GO' }));
    expect(text).toContain(t('board.itemLevel', { square: a!.name, level: levelText(3, t).toLowerCase() }));
    expect(text).toContain(t('board.itemMortgaged', { square: b!.name }));
    expect(text).toContain(t('board.itemLevel', { square: c!.name, level: levelText(5, t).toLowerCase() }));
    expect(text).toContain(t('board.cash', { amount: '₦1,500' }));
    if (lang !== 'pcm') expect(text).not.toMatch(/Game board|is on|owns |cash,|mortgaged/); // Pidgin keeps some English words
    expect(text).not.toMatch(/\{\w+\}/);
    cleanup();
    render(<Board state={createGame(['Tunde', 'Amaka'], 4)} colors={['#000', '#111']} active={0} detailed />);
    expect(label()).toContain(t('board.ownsNothing'));
  });

  it.each(OTHER)('%s: a tax square’s hover title says how much to pay', (lang) => {
    saveSettings({ ...DEFAULT_SETTINGS, language: lang });
    const t = makeT(lang);
    const tax = BOARD.find((q) => q.kind === 'tax')!;
    render(<Board state={createGame(['Tunde', 'Amaka'], 4)} colors={['#000', '#111']} active={0} />);
    expect(document.body.innerHTML).toContain(t('board.pay', { name: tax.name, amount: `₦${tax.amount!.toLocaleString('en-US')}` }));
  });
});

describe('rent event card', () => {
  const rentEvent = () => {
    const prev = createGame(['Tunde', 'Amaka'], 4);
    const sq = BOARD.find((q) => q.kind === 'prop')!;
    prev.players[0]!.pos = sq.i;
    const next: GameState = { ...prev, holdings: { ...prev.holdings, [sq.i]: { owner: 1, houses: 2, mortgaged: false } }, log: [...prev.log, `Tunde pays ₦30 rent to Amaka`] };
    return { prev, next, sq, e: detectEvent(prev, next)! };
  };

  it('keeps the square and the level apart, and the old combined text', () => {
    const { e, sq } = rentEvent();
    expect(e).toMatchObject({ kind: 'rent', square: sq.name, houses: 2, place: `${sq.name} · 2 houses` });
  });

  it('English card is unchanged', () => {
    const { e, next, sq } = rentEvent();
    render(<EventCard event={e} state={next} onClose={() => {}} />);
    expect(screen.getByText(`${sq.name} · 2 houses`)).toBeTruthy();
  });

  it.each(OTHER)('%s: the level after the square is in the player’s language', (lang) => {
    saveSettings({ ...DEFAULT_SETTINGS, language: lang });
    const t = makeT(lang);
    const { e, next, sq } = rentEvent();
    render(<EventCard event={e} state={next} onClose={() => {}} />);
    expect(screen.getByText(`${sq.name} · ${levelText(2, t).toLowerCase()}`)).toBeTruthy();
  });
});
