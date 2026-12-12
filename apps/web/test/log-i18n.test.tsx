// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, createGame, playBots } from '@lagos/engine';
import type { GameState } from '@lagos/engine';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { EventCard } from '@/components/EventCard';
import { DeckScreen, LogScreen } from '@/components/screens/Menu';
import { cardText, cardTitle } from '@/lib/card-i18n';
import { makeT } from '@/lib/i18n';
import { isKnownLogLine, translateLog } from '@/lib/log-i18n';
import { DEFAULT_SETTINGS, saveSettings } from '@/lib/settings';
import type { Lang } from '@/lib/settings';

const OTHER: Lang[] = ['pcm', 'yo', 'ig', 'ha'];
const ALL: Lang[] = ['en', ...OTHER];
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

/** One line of every kind the engine writes (the bot games below prove the list is complete in practice). */
const SAMPLES = [
  'Tunde wins', 'Tunde is bankrupt', 'The trade with Amaka was cancelled', 'Tunde resigned',
  'Tunde owes ₦120 and must raise cash', 'Tunde goes to jail', 'Tunde passes GO (+₦200)',
  'Tunde pays ₦150 Income Tax', 'Tunde wins the ₦340 Free Parking jackpot', 'Tunde pays ₦30 rent to Amaka',
  'Tunde drew "Fuel queue"', 'Auction started for Lekki Phase 1', 'Amaka won Lekki Phase 1 for ₦260', 'Lekki Phase 1 went unsold',
  'Tunde sits in the go-slow and misses a move', 'Tunde rolled 4 + 3', 'Tunde owes the ₦50 jail fee and must raise cash',
  'Tunde rolled three doubles', 'Tunde bought Yaba for ₦120', 'Tunde declined Yaba', 'Yaba stays unsold', 'Tunde paid ₦100 Luxury Tax',
  'Tunde paid ₦50 for an okada and beat the go-slow', 'Tunde will wait out the go-slow', 'Amaka bids ₦210', 'Amaka passes',
  'Tunde paid ₦50 to leave jail', 'Tunde used a Get out of jail free card', 'Tunde mortgaged Yaba', 'Tunde unmortgaged Yaba',
  'Tunde built on Yaba (hotel)', 'Tunde built on Yaba (3 house(s))', 'Tunde sold a house on Yaba', 'Tunde offers a trade to Amaka',
  'Amaka accepted the trade with Tunde', 'Amaka declined the trade', 'Tunde cancelled the trade', 'Tunde paid the ₦75 debt',
];

describe('log translation', () => {
  it('has a pattern for every line the engine writes, and English is shown exactly as written', () => {
    const lines = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const s = createGame(['Tunde', 'Amaka', 'Chidi'], seed, { jackpot: seed % 2 === 0, auctionOnDecline: seed % 3 !== 0 });
      for (const l of playBots(s, { 0: 'balanced', 1: 'aggressive', 2: 'cautious' }, 20000).state.log) if (l) lines.add(l);
    }
    expect(lines.size).toBeGreaterThan(30);
    const en = makeT('en');
    for (const l of [...lines, ...SAMPLES]) {
      expect(isKnownLogLine(l), `no pattern for: ${l}`).toBe(true);
      expect(translateLog(en, l), l).toBe(l);
    }
  });

  it.each(OTHER)('%s: every line is translated, keeps names, amounts and square names, and leaves no {placeholder}', (lang) => {
    const t = makeT(lang);
    for (const l of SAMPLES) {
      const out = translateLog(t, l);
      expect(out, l).not.toBe(l);
      expect(out, l).not.toMatch(/\{\w+\}/);
      for (const who of ['Tunde', 'Amaka'].filter((p) => l.includes(p))) expect(out, l).toContain(who);
      for (const money of l.match(/₦\d+/g) ?? []) expect(out, l).toContain(money);
      for (const place of ['Lekki Phase 1', 'Yaba', 'Income Tax', 'Luxury Tax'].filter((p) => l.includes(p))) expect(out, l).toContain(place);
    }
  });

  it('picks the right pattern when two could match', () => {
    const t = makeT('ha');
    expect(translateLog(t, 'Amaka declined the trade')).toBe(t('log.rejected', { name: 'Amaka' }));
    expect(translateLog(t, 'Tunde declined Yaba')).toBe(t('log.declined', { name: 'Tunde', square: 'Yaba' }));
    expect(translateLog(t, 'Tunde pays ₦30 rent to Amaka')).toBe(t('log.rent', { name: 'Tunde', amount: '₦30', other: 'Amaka' }));
    expect(translateLog(t, 'Tunde unmortgaged Yaba')).toBe(t('log.unmortgaged', { name: 'Tunde', square: 'Yaba' }));
    expect(translateLog(t, 'Tunde wins the ₦340 Free Parking jackpot')).toBe(t('log.jackpot', { name: 'Tunde', amount: '₦340' }));
    expect(translateLog(t, 'Tunde built on Yaba (3 house(s))')).toBe(t('log.built', { name: 'Tunde', square: 'Yaba', level: t('log.levelHouses', { n: 3 }) }));
    expect(translateLog(t, 'Tunde built on Yaba (hotel)')).toContain(t('log.levelHotel'));
  });

  it('translates the title of a drawn card, and shows an unknown line as written', () => {
    const t = makeT('yo');
    expect(translateLog(t, 'Tunde drew "Fuel queue"')).toContain(cardTitle(t, CARDS.find((c) => c.title === 'Fuel queue')!));
    expect(translateLog(t, 'Something new the engine says')).toBe('Something new the engine says');
  });
});

describe('cards', () => {
  it.each(ALL)('%s: every card has a title and text with its amounts filled in', (lang) => {
    const t = makeT(lang);
    for (const c of CARDS) {
      const text = cardText(t, c); const title = cardTitle(t, c);
      expect(text, c.id).not.toMatch(/\{\w+\}/);
      expect(title.length, c.id).toBeGreaterThan(0);
      const e = c.effect;
      const amounts = e.k === 'collect' || e.k === 'pay' || e.k === 'collectEach' ? [e.n] : e.k === 'repairs' ? [e.house, e.hotel] : e.k === 'stuck' ? [e.fee] : [];
      for (const a of amounts) expect(text, c.id).toContain(`₦${a}`);
      if (e.k === 'back') expect(text, c.id).toContain(String(e.n));
      if (lang !== 'en' && lang !== 'pcm') expect([text, title].join()).not.toBe([c.text, c.title].join());
    }
  });

  it('English matches the engine word for word, so the two cannot drift apart', () => {
    const t = makeT('en');
    for (const c of CARDS) { expect(cardText(t, c), c.id).toBe(c.text); expect(cardTitle(t, c), c.id).toBe(c.title); }
  });
});

describe('screens', () => {
  const state = (): GameState => {
    const s = createGame(['Tunde', 'Amaka'], 5);
    s.log = ['Tunde rolled 4 + 3', 'Tunde bought Yaba for ₦120', 'Amaka pays ₦30 rent to Tunde'];
    return s;
  };

  it.each(OTHER)('%s: the game log, the card deck and a drawn card show in the player’s language', (lang) => {
    saveSettings({ ...DEFAULT_SETTINGS, language: lang });
    const t = makeT(lang);
    const log = render(<LogScreen state={state()} colors={['#000', '#111']} onBack={() => {}} />);
    expect(screen.getByRole('heading', { name: t('pause.log') })).toBeTruthy();
    expect(screen.getByText(t('log.bought', { name: 'Tunde', square: 'Yaba', amount: '₦120' }))).toBeTruthy();
    expect(screen.getByText(t('menu.logHead', { players: 2, round: 1 }))).toBeTruthy();
    expect(screen.queryByText('Tunde bought Yaba for ₦120')).toBeNull();
    log.unmount();

    const deck = render(<DeckScreen state={state()} onBack={() => {}} />);
    expect(screen.getByRole('heading', { name: t('pause.deck') })).toBeTruthy();
    const fuel = CARDS.find((c) => c.id === 'goslow:2')!;
    expect(screen.getByText(cardTitle(t, fuel))).toBeTruthy();
    expect(screen.getByText(cardText(t, fuel))).toBeTruthy();
    expect(screen.getAllByText(t('menu.tagKeep'))).toHaveLength(2);
    deck.unmount();

    const s = state();
    render(<EventCard event={{ kind: 'card', seat: 0, deck: 'goslow', id: fuel.id, title: fuel.title, text: fuel.text }} state={s} onClose={() => {}} />);
    expect(screen.getByRole('heading', { name: cardTitle(t, fuel) })).toBeTruthy();
    expect(screen.getByText(cardText(t, fuel))).toBeTruthy();
  });

  it('English screens are unchanged', () => {
    render(<LogScreen state={state()} colors={['#000', '#111']} onBack={() => {}} />);
    expect(screen.getByText('Tunde bought Yaba for ₦120')).toBeTruthy();
    expect(screen.getByText('Latest first · 2 players · round 1')).toBeTruthy();
    cleanup();
    render(<DeckScreen state={state()} onBack={() => {}} />);
    expect(screen.getByText('Fuel queue')).toBeTruthy();
    expect(screen.getAllByText('COMMUNITY').length).toBeGreaterThan(0);
  });
});
