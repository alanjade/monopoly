// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { OnlineScreen } from '@/components/screens/Online';
import { onWifi, WIFI_KEY } from '@/lib/rooms-url';

afterEach(() => { cleanup(); sessionStorage.clear(); });

describe('create room screen on Wi-Fi or hotspot', () => {
  it('says Play online normally', () => {
    render(<OnlineScreen />);
    expect(screen.getByRole('heading', { name: 'Play online' })).toBeTruthy();
  });
  it('is headed for Wi-Fi after the host screen', () => {
    sessionStorage.setItem(WIFI_KEY, '1');
    render(<OnlineScreen />);
    expect(screen.getByRole('heading', { name: 'Host on Wi-Fi or hotspot' })).toBeTruthy();
    expect(document.body.textContent).not.toContain('Play online');
  });
  it('knows friends on the hotspot, and the website', () => {
    expect(onWifi({ hostname: '192.168.43.1' })).toBe(true);
    sessionStorage.setItem(WIFI_KEY, '1');
    expect(onWifi({ hostname: 'dicencards.vercel.app' })).toBe(false);
  });
});
