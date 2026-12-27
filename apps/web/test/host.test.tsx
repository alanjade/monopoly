// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { HostScreen } from '@/components/screens/Host';
import { hostKind } from '@/lib/lan';
import { roomsUrl } from '@/lib/online';

afterEach(cleanup);

describe('hostKind', () => {
  it('knows private network addresses', () => {
    for (const h of ['192.168.43.1', '10.0.0.7', '172.16.0.5', '172.31.9.9', '169.254.1.2', 'mylaptop.local', 'fd12:3456::1']) expect(hostKind(h), h).toBe('lan');
  });
  it('knows loopback', () => {
    for (const h of ['localhost', '127.0.0.1', '[::1]']) expect(hostKind(h), h).toBe('loopback');
  });
  it('treats everything else as the internet', () => {
    for (const h of ['lagos-tycoon.example.com', '172.15.0.1', '172.32.0.1', '8.8.8.8', '192.169.0.1']) expect(hostKind(h), h).toBe('internet');
  });
});

describe('roomsUrl', () => {
  it('uses port 8787 of the machine that served the page', () => {
    expect(roomsUrl({ protocol: 'http:', hostname: '192.168.43.1' })).toBe('ws://192.168.43.1:8787');
    expect(roomsUrl({ protocol: 'http:', hostname: 'localhost' })).toBe('ws://localhost:8787');
    expect(roomsUrl({ protocol: 'https:', hostname: 'game.example.com' })).toBe('wss://game.example.com:8787');
    expect(roomsUrl({ protocol: 'http:', hostname: 'fd12::1' })).toBe('ws://[fd12::1]:8787');
  });
  it('falls back to localhost with no page (server rendering)', () => {
    expect(roomsUrl(undefined)).toBe('ws://localhost:8787');
  });
  it('prefers the NEXT_PUBLIC_ROOMS_URL setting', () => {
    vi.stubEnv('NEXT_PUBLIC_ROOMS_URL', 'wss://rooms.example.workers.dev/');
    expect(roomsUrl({ protocol: 'http:', hostname: '192.168.1.5' })).toBe('wss://rooms.example.workers.dev');
    vi.unstubAllEnvs();
  });
});

describe('Host screen', () => {
  it('on a local network address shows the QR code, the address and the create and join buttons', () => {
    render(<HostScreen kind="lan" origin="http://192.168.43.1:3000" />);
    expect(screen.getByRole('img', { name: /192\.168\.43\.1:3000/ })).toBeTruthy();
    expect(screen.getByText('http://192.168.43.1:3000')).toBeTruthy();
    expect(screen.getByText('Create a room').closest('a')!.getAttribute('href')).toBe('/online');
    expect(screen.getByText('Join with code').closest('a')!.getAttribute('href')).toBe('/join?from=host');
  });

  it('opened from a game (?game=whot), creates the room in that game and Back returns to it', () => {
    window.history.pushState({}, '', '/host?game=whot');
    render(<HostScreen kind="lan" origin="http://192.168.43.1:3000" />);
    expect(screen.getByText('Create a room').closest('a')!.getAttribute('href')).toBe('/online#whot');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/whot');
    window.history.pushState({}, '', '/');
  });

  it('on localhost warns that friends cannot reach it and shows no QR code', () => {
    render(<HostScreen kind="loopback" origin="http://localhost:3000" />);
    expect(screen.getByText(/You opened this as localhost/)).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('in the app, picks up a hotspot turned on while the screen is open, and notices it going off', async () => {
    vi.useFakeTimers();
    let now = '';
    window.DiceNCardsHost = { origin: () => now };
    const tick = () => act(() => vi.advanceTimersByTimeAsync(2000));
    render(<HostScreen />);
    await tick();
    expect(screen.queryByRole('img')).toBeNull();
    now = 'http://192.168.43.1:8787';
    await tick();
    expect(screen.getByRole('img', { name: /192\.168\.43\.1:8787/ })).toBeTruthy();
    now = '';
    await tick();
    expect(screen.queryByRole('img')).toBeNull();
    delete window.DiceNCardsHost;
    vi.useRealTimers();
  });

  it('on the internet points to the Android app and never to a laptop command', () => {
    render(<HostScreen kind="internet" origin="https://lagos.example" />);
    expect(screen.getByText(/To play without internet/)).toBeTruthy();
    expect(screen.getByText('On an Android phone, open the DiceN\'Cards app.')).toBeTruthy();
    expect(document.body.textContent).not.toContain('npm run host');
  });
});
