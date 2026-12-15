/**
 * The daily limit on finished online games, as a room sees it. A room knows nothing about accounts or databases:
 * it asks its `gate` three questions. Hosts with no gate (a laptop or phone hosting on Wi-Fi) have no limit at all.
 */
export interface LimitInfo { /** Online games finished today. */ used: number; /** Free games plus any bonus earned (an ad watched). */ allowed: number; /** When the count starts again (ms epoch, midnight in Lagos). */ resetAt: number }

export type GateVerdict = { ok: true } | { ok: false; limit: LimitInfo };

export interface RoomGate {
  /** Online play needs an account: guests are turned away instead of passing without a limit. */
  requireSignIn?: boolean;
  /** Who is this? `auth` is the sign-in token the player sent. Null for a guest, or a token that does not check out. */
  identify(auth: string | undefined): Promise<string | null>;
  /** May this player take a seat in a new online game right now? Guests (null) are the client's business, so they pass. */
  check(userId: string | null): Promise<GateVerdict>;
  /** One more finished online game for this player. May throw: the room tries again at the next chance. */
  finish(userId: string): Promise<void>;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Lagos is UTC+1 all year (no daylight saving). */
const LAGOS = HOUR;

/** "2026-12-13": the calendar day in Lagos, which is what a player counts a day as. */
export const lagosDay = (now: number): string => new Date(now + LAGOS).toISOString().slice(0, 10);

/** The next midnight in Lagos, as ms epoch. */
export const nextLagosMidnight = (now: number): number => (Math.floor((now + LAGOS) / DAY) + 1) * DAY - LAGOS;

/** The verdict for a player's day. `free` of 0 (or less) means no limit. */
export function verdict(free: number, status: { finished: number; bonus: number }, now: number): GateVerdict {
  if (!(free > 0)) return { ok: true };
  const allowed = free + status.bonus;
  return status.finished >= allowed ? { ok: false, limit: { used: status.finished, allowed, resetAt: nextLagosMidnight(now) } } : { ok: true };
}
