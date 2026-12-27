// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { appOrigin, loadNativeOrigin } from '@/lib/native';
import { joinLink } from '@/lib/online';

afterEach(() => { delete window.Capacitor; delete window.DiceNCardsHost; sessionStorage.clear(); window.history.replaceState({}, '', '/'); });

describe('native origin (Android app)', () => {
  it('is the page address outside the app', async () => {
    expect(await loadNativeOrigin()).toBeNull();
    expect(appOrigin()).toBe(window.location.origin);
    expect(joinLink('ABC234')).toBe(`${window.location.origin}/join?code=ABC234&game=monopoly`);
  });

  it('uses the phone address the app reports', async () => {
    window.Capacitor = { Plugins: { LagosHost: { status: async () => ({ origin: 'http://192.168.43.1:8787/' }) } } };
    expect(await loadNativeOrigin()).toBe('http://192.168.43.1:8787');
    expect(joinLink('ABC234')).toBe('http://192.168.43.1:8787/join?code=ABC234&game=monopoly');
  });

  it('ignores a missing network or a bad answer', async () => {
    window.Capacitor = { Plugins: { LagosHost: { status: async () => ({}) } } };
    expect(await loadNativeOrigin()).toBeNull();
    window.Capacitor = { Plugins: { LagosHost: { status: async () => { throw new Error('no wifi'); } } } };
    expect(await loadNativeOrigin()).toBeNull();
    expect(appOrigin()).toBe(window.location.origin);
  });

  it('asks the app again each time, so a hotspot turned on or off later is seen', async () => {
    let now = '';
    window.DiceNCardsHost = { origin: () => now };
    expect(await loadNativeOrigin()).toBeNull();
    now = 'http://192.168.43.1:8787';
    expect(await loadNativeOrigin()).toBe(now);
    expect(appOrigin()).toBe(now);
    now = '';
    expect(await loadNativeOrigin()).toBeNull();
  });

  it('takes the address the launcher page passes in, only if it is a private http address', async () => {
    window.history.replaceState({}, '', '/online?host=http://192.168.43.1:8787');
    expect(await loadNativeOrigin()).toBe('http://192.168.43.1:8787');
    sessionStorage.clear();
    window.history.replaceState({}, '', '/online?host=http://evil.example.com');
    expect(await loadNativeOrigin()).toBeNull();
  });
});
