import { hostKind } from './lan';

/**
 * On a laptop host (`npm run host`) there are no accounts. Each phone makes itself a random ticket, keeps it, and sends it where a
 * sign-in token would go; the host only uses it to tell one player from another (tournaments, mostly). It is not a password.
 * A rooms server on a private address (192.168.x.x, localhost…) is taken to be such a host; a site on the internet is not.
 */
export const isLocalServer = (url: string): boolean => {
  try { return hostKind(new URL(url.replace(/^ws/, 'http')).hostname) !== 'internet'; } catch { return false; }
};

const KEY = 'lagos-tycoon:lan-ticket';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function lanTicket(): string {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved && /^lan:[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved;
  } catch { /* private mode: a new ticket each visit */ }
  const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
  const ticket = `lan:${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')}`;
  try { window.localStorage.setItem(KEY, ticket); } catch { /* as above */ }
  return ticket;
}
