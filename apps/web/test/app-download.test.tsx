// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppDownload } from '@/components/AppDownload';
import { apkUrl, canOfferApk } from '@/lib/apk-link';

const ANDROID = 'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1';

afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Capacitor bridge on the game pages', () => {
  it('lists the server address with http, or the pages get no plugins (no ads)', () => {
    // The launcher's SERVER. A bare host in allowNavigation only gets the bridge over https.
    const server = /const SERVER = '([^']+)'/.exec(readFileSync('../../android-app/launcher/index.html', 'utf8'))![1];
    const config = JSON.parse(readFileSync('../../android-app/capacitor.config.json', 'utf8')) as { server: { allowNavigation: string[] } };
    expect(config.server.allowNavigation).toContain(server);
  });
});

describe('Android app download link', () => {
  it('is offered in a normal browser, on Android and on desktop', () => {
    expect(canOfferApk({ navigator: { userAgent: ANDROID } })).toBe(true);
    expect(canOfferApk({ navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' } })).toBe(true);
  });
  it('is not offered inside the app, in an installed web app, or on an iPhone', () => {
    expect(canOfferApk({ navigator: { userAgent: ANDROID }, Capacitor: { isNativePlatform: () => true } })).toBe(false);
    expect(canOfferApk({ navigator: { userAgent: ANDROID }, matchMedia: () => ({ matches: true }) })).toBe(false);
    expect(canOfferApk({ navigator: { userAgent: IPHONE } })).toBe(false);
    // The app's own pages from the phone's server: no Capacitor bridge, only the user agent says so.
    expect(canOfferApk({ navigator: { userAgent: `${ANDROID} DiceNCardsApp` } })).toBe(false);
  });
  it('points at the android-latest release unless NEXT_PUBLIC_APK_URL says otherwise', () => {
    expect(apkUrl()).toMatch(/\/releases\/download\/android-latest\/dicencards\.apk$/);
    vi.stubEnv('NEXT_PUBLIC_APK_URL', 'https://example.com/app.apk');
    expect(apkUrl()).toBe('https://example.com/app.apk');
  });
  it('renders the link in a browser and nothing on an iPhone', async () => {
    vi.stubGlobal('navigator', { userAgent: ANDROID });
    render(<AppDownload />);
    const a = (await screen.findByText('Get the Android app')) as HTMLAnchorElement;
    expect(a.getAttribute('href')).toMatch(/dicencards\.apk$/);
    cleanup();
    vi.stubGlobal('navigator', { userAgent: IPHONE });
    const { container } = render(<AppDownload />);
    expect(container.textContent).toBe('');
  });
});
