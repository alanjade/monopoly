import type { RoomGate } from './gate';

/**
 * Who is who on a laptop host, where there are no accounts. Each phone makes itself a random ticket (`lan:` and an id) and sends it
 * where a sign-in token would go. It only tells one player from another at a venue, so it is not a password: anyone on the Wi-Fi
 * could invent one. There is no daily limit on a laptop host.
 */
export const LAN_TICKET = /^lan:[A-Za-z0-9_-]{8,64}$/;

export const lanGate = (): RoomGate => ({
  identify: async (auth) => (typeof auth === 'string' && LAN_TICKET.test(auth) ? auth : null),
  check: async () => ({ ok: true }),
  finish: async () => {},
});
