// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { isLocalServer, lanTicket } from '@/lib/lan-ticket';

beforeEach(() => window.localStorage.clear());

describe('isLocalServer', () => {
  it('is true for a laptop on the same Wi-Fi and for this machine, false for the internet', () => {
    for (const url of ['ws://192.168.1.20:8787', 'http://10.0.0.5:8787', 'ws://localhost:8787', 'ws://[::1]:8787', 'ws://tunde-laptop.local:8787', 'ws://172.20.1.1:8787']) expect(isLocalServer(url)).toBe(true);
    for (const url of ['wss://rooms.example.workers.dev', 'https://lagos.example.com', 'ws://172.40.1.1:8787', 'not a url']) expect(isLocalServer(url)).toBe(false);
  });
});

describe('lanTicket', () => {
  it('makes one ticket and keeps it, in the shape the host accepts', () => {
    const a = lanTicket();
    expect(a).toMatch(/^lan:[A-Za-z0-9_-]{8,64}$/);
    expect(lanTicket()).toBe(a);
    window.localStorage.setItem('lagos-tycoon:lan-ticket', 'garbage');
    expect(lanTicket()).toMatch(/^lan:/);
  });
});
