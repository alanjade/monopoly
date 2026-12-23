// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WIFI_KEY, roomsUrl } from '../lib/rooms-url';

const at = (hostname: string) => roomsUrl({ protocol: 'http:', hostname });

describe('rooms server inside the Android app', () => {
  afterEach(() => { vi.unstubAllEnvs(); sessionStorage.clear(); });

  it('uses the cloud server for the app\'s own pages only', () => {
    vi.stubEnv('NEXT_PUBLIC_CLOUD_ROOMS_URL', 'wss://rooms.example/');
    expect(at('127.0.0.1')).toBe('wss://rooms.example');
    expect(at('192.168.43.1')).toBe('ws://192.168.43.1:8787');
  });

  it('stays on the phone for a Wi-Fi visit', () => {
    vi.stubEnv('NEXT_PUBLIC_CLOUD_ROOMS_URL', 'wss://rooms.example');
    sessionStorage.setItem(WIFI_KEY, '1');
    expect(at('127.0.0.1')).toBe('ws://127.0.0.1:8787');
  });

  it('changes nothing without the setting', () => {
    expect(at('127.0.0.1')).toBe('ws://127.0.0.1:8787');
  });
});
