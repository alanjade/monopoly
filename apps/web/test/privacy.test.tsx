// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrivacyPage, PRIVACY_UPDATED } from '@/components/screens/Privacy';
import { SettingsPage } from '@/components/screens/Prefs';
import { GET } from '@/app/app-ads.txt/route';
import { googlePublisher } from '@/lib/adsense';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));

beforeEach(() => window.localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe('privacy policy page', () => {
  it('covers each thing the app collects or shows, with a date', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeTruthy();
    for (const h of ['What stays on your phone', 'Playing online or on Wi-Fi', 'Signing in (optional)', 'Anonymous usage statistics (optional)', 'Ads', 'Permissions in the Android app', 'Who handles the data', 'How long we keep it', 'Your choices and rights', 'Children', 'Contact']) {
      expect(screen.getByRole('heading', { level: 2, name: h }), h).toBeTruthy();
    }
    expect(screen.getByText(new RegExp(`Last updated: ${PRIVACY_UPDATED}`))).toBeTruthy();
  });

  it('goes Back to Settings', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/settings');
  });

  it('shows the contact email once it is set, and the Google Play listing until then', () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/developer contact on our Google Play listing/)).toBeTruthy();
    cleanup();
    vi.stubEnv('NEXT_PUBLIC_PRIVACY_EMAIL', 'privacy@example.com');
    render(<PrivacyPage />);
    expect(screen.getByRole('link', { name: 'privacy@example.com' }).getAttribute('href')).toBe('mailto:privacy@example.com');
  });

  it('is linked from Settings', () => {
    render(<SettingsPage />);
    expect(screen.getByRole('link', { name: /Privacy policy/ }).getAttribute('href')).toBe('/privacy');
  });
});

describe('app-ads.txt', () => {
  it('404s until a Google publisher id is set', async () => {
    expect((await GET()).status).toBe(404);
  });
  it('is built from the AdSense client id', async () => {
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-1234567890123456');
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/plain/);
    expect(await res.text()).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  });
  it('falls back to the publisher inside the AdMob rewarded unit id', () => {
    vi.stubEnv('NEXT_PUBLIC_ADMOB_REWARDED_ID', 'ca-app-pub-1234567890123456/1112223334');
    expect(googlePublisher()).toBe('1234567890123456');
    vi.stubEnv('NEXT_PUBLIC_ADMOB_REWARDED_ID', 'ca-app-pub-3940256099942544/5224354917'.replace('3940256099942544', 'abc'));
    expect(googlePublisher()).toBe('');
  });
  it('is not served from the Wi-Fi hosted copy, which is not the registered site', () => {
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-1234567890123456');
    vi.stubEnv('NEXT_PUBLIC_STATIC_EXPORT', '1');
    expect(googlePublisher()).toBe('');
    expect(GET().status).toBe(404);
  });
});
