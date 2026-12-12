// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOARD, createGame } from '@lagos/engine';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { ChatScreen } from '@/components/screens/Chat';
import { HostScreen } from '@/components/screens/Host';
import { RulesPage } from '@/components/screens/Rules';
import { TutorialPage } from '@/components/screens/Tutorial';
import { TradeBuilder } from '@/components/TradeBuilder';
import { DEFAULT_SETTINGS, saveSettings } from '@/lib/settings';
import { makeT } from '@/lib/i18n';
import type { Lang } from '@/lib/settings';

const LANGS: Lang[] = ['pcm', 'yo', 'ig', 'ha'];
const setLang = (language: Lang) => saveSettings({ ...DEFAULT_SETTINGS, language });
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);
const noop = () => {};
/** Raw dictionary keys must never show on screen. */
const noKeys = () => expect(document.body.textContent).not.toMatch(/\b(wifi|chat|tb|rules|tut)\.[A-Za-z0-9]+/);

describe('English stays as it was', () => {
  it('shows the original texts', () => {
    render(<TutorialPage />);
    expect(screen.getByText('Roll and move')).toBeTruthy();
    expect(screen.getByText('Quick start · 1 of 4')).toBeTruthy();
    cleanup();
    render(<HostScreen kind="internet" />);
    expect(screen.getByText('Host on Wi-Fi or hotspot')).toBeTruthy();
    expect(screen.getByText('A phone cannot host yet. That needs the Android app.')).toBeTruthy();
    expect(document.querySelector('code')?.textContent).toBe('npm run host');
  });
});

describe.each(LANGS)('%s', (lang) => {
  const t = makeT(lang);
  beforeEach(() => setLang(lang));

  it('Wi-Fi host: every state, with the command still shown as code', () => {
    const { unmount } = render(<HostScreen kind="internet" />);
    expect(screen.getByText(t('wifi.noNetTitle'))).toBeTruthy();
    expect(screen.getByText(t('wifi.s2'))).toBeTruthy();
    expect(screen.getByText(t('wifi.noPhone'))).toBeTruthy();
    expect(document.querySelectorAll('code')).toHaveLength(1);
    expect(document.querySelector('code')?.textContent).toBe('npm run host');
    noKeys(); unmount();

    const lan = render(<HostScreen kind="lan" origin="http://192.168.0.12:3000" />);
    expect(screen.getByText(t('wifi.friendsTitle'))).toBeTruthy();
    expect(screen.getByText(t('wifi.f3', { join: t('home.joinQr') }))).toBeTruthy();
    expect(screen.getByRole('img', { name: t('wifi.addrAria', { origin: 'http://192.168.0.12:3000' }) })).toBeTruthy();
    noKeys(); lan.unmount();

    render(<HostScreen kind="loopback" />);
    expect(screen.getByText(t('wifi.localTitle'))).toBeTruthy();
    expect(document.querySelector('code')?.textContent).toBe('npm run host');
    expect(document.body.textContent).toContain('http://192.168.0.12:3000');
    noKeys();
  });

  it('table talk: word replies are translated, emoji replies are not, and tapping still sends the index', () => {
    const onSend = vi.fn();
    render(<ChatScreen chat={[{ from: 2, name: 'Amaka', q: 3, at: 1 }, { from: 1, name: 'Tunde', q: 0, at: 2 }]} me={1} onSend={onSend} onClose={noop} />);
    expect(screen.getByRole('heading', { name: t('chat.title') })).toBeTruthy();
    expect(screen.getAllByText(t('chat.q3'))).toHaveLength(2); // the bubble and its reply chip
    expect(screen.getAllByText('😂').length).toBeGreaterThan(0);
    expect(screen.getByText(t('chat.you'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('chat.q5') }));
    expect(onSend).toHaveBeenCalledWith(5);
    noKeys();
  });

  it('trade builder', () => {
    const s = createGame(['Tunde', 'Bisi'], 3);
    const sq = BOARD.findIndex((x) => x.kind === 'prop');
    s.holdings[sq] = { owner: 0, houses: 0, mortgaged: false };
    s.players[0]!.jailCards = ['owambe'] as never;
    const send = vi.fn();
    render(<TradeBuilder state={s} seat={0} colors={['#000', '#111']} send={send} onClose={noop} />);
    expect(screen.getByRole('heading', { name: t('trade.with', { name: 'Bisi' }) })).toBeTruthy();
    expect(screen.getByText(t('trade.give'))).toBeTruthy();
    expect(screen.getByText(t('trade.get'))).toBeTruthy();
    expect(screen.getByText(t('tb.owns', { name: 'Bisi' }))).toBeTruthy();
    expect(screen.getByText(t('tb.jailCard'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('common.cancel') })).toBeTruthy();
    const offer = screen.getByRole('button', { name: t('tb.send') }) as HTMLButtonElement;
    expect(offer.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(`${t('trade.give')}: ${BOARD[sq]!.name}`));
    expect(offer.disabled).toBe(false);
    fireEvent.click(offer);
    expect(screen.getByRole('heading', { name: t('trade.sendQ', { name: 'Bisi' }) })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('trade.yesSend') }));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'PROPOSE_TRADE', to: 1 }));
    noKeys();
  });

  it('rules', () => {
    render(<RulesPage />);
    expect(screen.getByRole('heading', { name: t('rules.title') })).toBeTruthy();
    expect(screen.getByText(t('rules.intro'))).toBeTruthy();
    expect(screen.getByText(t('rules.timeOff'))).toBeTruthy();
    expect(screen.getByText(t('rules.bankT'))).toBeTruthy();
    expect(document.body.textContent).toMatch(/₦200/);   // amounts are filled in
    noKeys();
  });

  it('tutorial walks through the four steps', () => {
    render(<TutorialPage />);
    expect(screen.getByText(t('tut.quick', { n: 1, total: 4 }))).toBeTruthy();
    expect(screen.getByText(t('tut.s1T'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('tut.next') }));
    fireEvent.click(screen.getByRole('button', { name: t('tut.next') }));
    fireEvent.click(screen.getByRole('button', { name: t('tut.next') }));
    expect(screen.getByText(t('tut.s4X'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('tut.play') })).toBeTruthy();
    noKeys();
  });
});
