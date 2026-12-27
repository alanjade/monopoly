import { hostKind } from './lan';

/**
 * Where the rooms server lives. In production set NEXT_PUBLIC_ROOMS_URL (wss://…workers.dev).
 * Without it the server is assumed to run on port 8787 of the same machine that served this page, which is
 * what `npm run host` does: phones that opened http://192.168.x.x:8787 reach ws://192.168.x.x:8787.
 */
/**
 * The Android app opens the pages from its own server on 127.0.0.1, but "Play online" there must reach the Worker, like the website.
 * A visit that went through the Wi-Fi host screen stays on the phone's server. Friends on the hotspot open a LAN address, so they never match.
 */
export const WIFI_KEY = 'lagos-tycoon:wifi';
/** This visit is Wi-Fi or hotspot play: a page served from a LAN address, or the hosting phone after its Wi-Fi host screen. */
export function onWifi(loc: { hostname: string } | undefined = typeof window === 'undefined' ? undefined : window.location): boolean {
  if (!loc) return false;
  const kind = hostKind(loc.hostname);
  if (kind !== 'loopback') return kind === 'lan';
  try { return !!sessionStorage.getItem(WIFI_KEY); } catch { return false; }
}
export function appCloudUrl(loc: { hostname: string } | undefined = typeof window === 'undefined' ? undefined : window.location): string | null {
  const cloud = process.env.NEXT_PUBLIC_CLOUD_ROOMS_URL;
  if (!cloud || loc?.hostname !== '127.0.0.1') return null;
  try { if (sessionStorage.getItem(WIFI_KEY)) return null; } catch { /* storage off: treat as online */ }
  return cloud.replace(/\/$/, '');
}

export function roomsUrl(loc: { protocol: string; hostname: string } | undefined = typeof window === 'undefined' ? undefined : window.location): string {
  const env = process.env.NEXT_PUBLIC_ROOMS_URL;
  if (env) return env.replace(/\/$/, '');
  if (!loc) return 'ws://localhost:8787';
  const cloud = appCloudUrl(loc);
  if (cloud) return cloud;
  const host = loc.hostname.includes(':') ? `[${loc.hostname}]` : loc.hostname; // IPv6 literal
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${host}:8787`;
}

/** Where the rooms server answers plain requests (the same host as the WebSocket). */
export const roomsHttp = (): string => roomsUrl().replace(/^ws/, 'http');
