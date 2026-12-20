/**
 * Where the rooms server lives. In production set NEXT_PUBLIC_ROOMS_URL (wss://…workers.dev).
 * Without it the server is assumed to run on port 8787 of the same machine that served this page, which is
 * what `npm run host` does: phones that opened http://192.168.x.x:8787 reach ws://192.168.x.x:8787.
 */
export function roomsUrl(loc: { protocol: string; hostname: string } | undefined = typeof window === 'undefined' ? undefined : window.location): string {
  const env = process.env.NEXT_PUBLIC_ROOMS_URL;
  if (env) return env.replace(/\/$/, '');
  if (!loc) return 'ws://localhost:8787';
  const host = loc.hostname.includes(':') ? `[${loc.hostname}]` : loc.hostname; // IPv6 literal
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${host}:8787`;
}

/** Where the rooms server answers plain requests (the same host as the WebSocket). */
export const roomsHttp = (): string => roomsUrl().replace(/^ws/, 'http');
