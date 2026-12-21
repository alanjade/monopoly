import { describe, expect, it } from 'vitest';
import { QUICK_CHATS, isQuickChat } from '../src/chat';
import { PLAYER_COLORS, LobbyError, assertCanStart, cleanName, disconnect, emptyLobby, join, listing, openRooms, recordActivity, recordMiss, setReady, setWhotRules, takeBack, toPublic } from '../src/lobby';

const add = (l: ReturnType<typeof emptyLobby>, name: string, token = `t-${name}`) => join(l, { name }, token).member;

describe('lobby', () => {
  it('makes the first player the host and ready', () => {
    const l = emptyLobby();
    const a = add(l, 'Tunde');
    expect(l.hostId).toBe(a.id);
    expect(a.ready).toBe(true);
    expect(add(l, 'Amaka').ready).toBe(false);
  });

  it('keeps names unique and within 14 characters, and gives each player their own colour', () => {
    const l = emptyLobby();
    add(l, 'Amaka'); add(l, 'amaka'); add(l, '  ');
    expect(l.members.map((m) => m.name)).toEqual(['Amaka', 'amaka 2', 'Player 3']);
    expect(cleanName('x'.repeat(40), [], 1)).toHaveLength(14);
    expect(new Set(l.members.map((m) => m.color)).size).toBe(3);
    expect(join(l, { name: 'Bisi', color: l.members[0]!.color }, 'tb').member.color).not.toBe(l.members[0]!.color);
  });

  it('refuses a seventh player and anyone after the start', () => {
    const l = emptyLobby();
    for (let i = 0; i < PLAYER_COLORS.length; i++) add(l, `P${i}`);
    expect(() => add(l, 'Late')).toThrowError(expect.objectContaining({ code: 'full' }));
    l.started = true;
    l.members.pop();
    expect(() => add(l, 'Late')).toThrowError(expect.objectContaining({ code: 'started' }));
  });

  it('lets a returning player back in with their token, even after the start', () => {
    const l = emptyLobby();
    add(l, 'Tunde'); const b = add(l, 'Amaka', 'secret');
    l.started = true;
    disconnect(l, b.id);
    expect(l.members[1]!.connected).toBe(false);
    const back = join(l, { name: 'whoever', token: 'secret' }, 'unused');
    expect(back.reconnected).toBe(true);
    expect(back.member.id).toBe(b.id);
    expect(back.member.connected).toBe(true);
  });

  it('Whot! Knockout rounds and Finish order need three players: the host cannot pick them with two, or start them once people leave', () => {
    const l = emptyLobby(); l.game = 'whot';
    const a = add(l, 'Tunde'); const b = add(l, 'Amaka');
    setWhotRules(l, a.id, { mode: 'knockout' });
    expect(l.whot?.mode).toBeUndefined();
    const c = add(l, 'Chidi');
    setWhotRules(l, a.id, { mode: 'finish' });
    expect(l.whot?.mode).toBe('finish');
    for (const m of l.members) setReady(l, m.id, true);
    expect(() => assertCanStart(l, a.id)).not.toThrow();
    l.members = l.members.filter((m) => m.id !== c.id); // someone leaves after the choice
    expect(() => assertCanStart(l, a.id)).toThrowError(expect.objectContaining({ code: 'need_players' }));
    setWhotRules(l, a.id, { mode: 'finish' });
    expect(l.whot?.mode).toBeUndefined();
    expect(() => assertCanStart(l, a.id)).not.toThrow();
    void b;
  });

  it('needs two players, all ready, and the host to start', () => {
    const l = emptyLobby();
    const a = add(l, 'Tunde');
    expect(() => assertCanStart(l, a.id)).toThrowError(expect.objectContaining({ code: 'need_players' }));
    const b = add(l, 'Amaka');
    expect(() => assertCanStart(l, a.id)).toThrowError(expect.objectContaining({ code: 'not_ready' }));
    expect(() => assertCanStart(l, b.id)).toThrowError(expect.objectContaining({ code: 'not_host' }));
    setReady(l, b.id, true);
    expect(() => assertCanStart(l, a.id)).not.toThrow();
    setReady(l, b.id, false);
    expect(() => assertCanStart(l, a.id)).toThrowError(LobbyError);
  });

  it('removes a leaver before the start and hands hosting to the next player', () => {
    const l = emptyLobby();
    const a = add(l, 'Chidi'); const b = add(l, 'Tunde'); add(l, 'Amaka');
    expect(disconnect(l, a.id, 0, true)?.id).toBe(b.id);
    expect(l.hostId).toBe(b.id);
    expect(l.members.map((m) => m.name)).toEqual(['Tunde', 'Amaka']);
    expect(l.members[0]!.ready).toBe(true);
    expect(disconnect(l, 999)).toBeNull();
  });

  it('keeps the seat of someone who drops mid-game and moves hosting to an online player', () => {
    const l = emptyLobby();
    const a = add(l, 'Chidi'); add(l, 'Tunde');
    l.started = true;
    const next = disconnect(l, a.id);
    expect(next?.name).toBe('Tunde');
    expect(l.members).toHaveLength(2);
    expect(l.members[0]!.connected).toBe(false);
  });

  it('never leaks tokens to clients', () => {
    const l = emptyLobby();
    add(l, 'Tunde');
    expect(JSON.stringify(toPublic(l, 'KQ7M2X'))).not.toContain('t-Tunde');
    expect(toPublic(l, 'KQ7M2X').members[0]!.host).toBe(true);
  });
});

import { SEAT_HOLD_MS, botSeats, expire, holdLeft, nextDeadline, takeover } from '../src/lobby';

describe('seat hold', () => {
  const started = () => {
    const l = emptyLobby();
    const a = add(l, 'Tunde'); const b = add(l, 'Amaka', 'secret');
    l.started = true;
    return { l, a, b };
  };

  it('holds a dropped seat, then gives it to a bot when the time is up', () => {
    const { l, b } = started();
    disconnect(l, b.id, 1000);
    expect(nextDeadline(l)).toBe(1000 + SEAT_HOLD_MS);
    expect(holdLeft(b, 1000 + 1000)).toBe(SEAT_HOLD_MS - 1000);
    expect(expire(l, 1000 + SEAT_HOLD_MS - 1)).toHaveLength(0);
    expect(expire(l, 1000 + SEAT_HOLD_MS).map((m) => m.id)).toEqual([b.id]);
    expect(botSeats(l, [l.members[0]!.id, b.id])).toEqual({ 1: 'balanced' });
    expect(nextDeadline(l)).toBeNull();
  });

  it('lets only the host call a bot in, and only for an offline player', () => {
    const { l, a, b } = started();
    expect(() => takeover(l, a.id, b.id)).toThrowError(expect.objectContaining({ code: 'unknown_member' }));
    disconnect(l, b.id, 5);
    expect(() => takeover(l, b.id, b.id)).toThrowError(expect.objectContaining({ code: 'not_host' }));
    takeover(l, a.id, b.id, 'cautious');
    expect(b.bot).toBe('cautious');
  });

  it('gives the seat back to a player who returns', () => {
    const { l, b } = started();
    disconnect(l, b.id, 5);
    takeover(l, l.hostId!, b.id);
    const back = join(l, { token: 'secret' }, 'x').member;
    expect(back.bot).toBeNull();
    expect(back.offlineSince).toBeNull();
    expect(holdLeft(back, 99)).toBeNull();
  });
});

import { IDLE_MS, earliest } from '../src/lobby';

describe('deadlines', () => {
  it('picks the soonest deadline and ignores empty ones', () => {
    expect(earliest(null, null)).toBeNull();
    expect(earliest(500, null, 200)).toBe(200);
    expect(IDLE_MS).toBeGreaterThan(SEAT_HOLD_MS);
  });
});

describe('missed turns', () => {
  const started = () => {
    const l = emptyLobby();
    const a = add(l, 'Tunde'); const b = add(l, 'Amaka'); b.ready = true;
    l.started = true;
    return { l, a, b };
  };

  it('puts a bot in the seat after two missed turns in a row', () => {
    const { l, b } = started();
    expect(recordMiss(l, b.id, '1:1')).toBe(false);
    expect(b.bot).toBeNull();
    expect(recordMiss(l, b.id, '2:1')).toBe(true);
    expect(b.bot).toBe('balanced');
  });

  it('counts a turn once, however many of its clocks run out', () => {
    const { l, b } = started();
    recordMiss(l, b.id, '1:1'); recordMiss(l, b.id, '1:1'); recordMiss(l, b.id, '1:1');
    expect(b.bot).toBeNull();
    expect(b.missed).toBe(1);
  });

  it('starts counting again once the player acts', () => {
    const { l, b } = started();
    recordMiss(l, b.id, '1:1');
    recordActivity(l, b.id);
    expect(recordMiss(l, b.id, '2:1')).toBe(false);
    expect(b.bot).toBeNull();
  });

  it('lets a connected player take the seat back, and reconnecting does too', () => {
    const { l, b } = started();
    recordMiss(l, b.id, '1:1'); recordMiss(l, b.id, '2:1');
    takeBack(l, b.id);
    expect(b.bot).toBeNull();
    expect(b.missed).toBe(0);
    recordMiss(l, b.id, '3:1'); recordMiss(l, b.id, '4:1');
    disconnect(l, b.id);
    expect(join(l, { token: b.token }, 'x').member.bot).toBeNull();
  });

  it('refuses to take a seat in a game that has not started', () => {
    const l = emptyLobby(); const a = add(l, 'Tunde');
    expect(() => takeBack(l, a.id)).toThrow(LobbyError);
  });
});

describe('public room list', () => {
  it('lists only public, waiting, non-full rooms that someone is in', () => {
    const l = emptyLobby(); add(l, 'Tunde'); add(l, 'Amaka');
    expect(listing(l, 'ABC234')).toBeNull(); // private by default
    l.public = true;
    expect(listing(l, 'ABC234')).toEqual({ code: 'ABC234', host: 'Tunde', players: 2, max: 6, game: 'monopoly' });
    l.game = 'ludo';
    expect(listing(l, 'ABC234')).toEqual({ code: 'ABC234', host: 'Tunde', players: 2, max: 4, game: 'ludo' });
    // Two seats is all a Draughts room has, so with two in it, it is full and not listed.
    l.game = 'draughts';
    expect(listing(l, 'ABC234')).toBeNull();
    const one = emptyLobby(); add(one, 'Tunde'); one.public = true; one.game = 'draughts';
    expect(listing(one, 'ABC234')).toEqual({ code: 'ABC234', host: 'Tunde', players: 1, max: 2, game: 'draughts' });
    expect(toPublic(one, 'ABC234')).toMatchObject({ game: 'draughts', max: 2 });
    expect(() => { join(one, { name: 'Amaka' }, 't2'); join(one, { name: 'Late' }, 't3'); }).toThrow(/full/);
    l.game = undefined;
    l.started = true;
    expect(listing(l, 'ABC234')).toBeNull();
    l.started = false;
    l.members.forEach((m) => { m.connected = false; });
    expect(listing(l, 'ABC234')).toBeNull();
    l.members.forEach((m) => { m.connected = true; });
    for (const n of ['B', 'C', 'D', 'E']) add(l, n);
    expect(listing(l, 'ABC234')).toBeNull(); // six players: full
  });

  it('shows fresh, non-full listings newest first and drops old ones', () => {
    const now = 1_000_000_000;
    const e = (code: string, at: number, players = 2) => ({ code, host: code, players, max: 6, at });
    const out = openRooms([e('OLD234', now - 40 * 60_000), e('A23456', now - 1000), e('B23456', now - 500), e('FULL23', now, 6)], now);
    expect(out.map((r) => r.code)).toEqual(['B23456', 'A23456']);
    expect(out[0]).not.toHaveProperty('at');
  });
});

describe('quick chats', () => {
  it('accepts only a position in the list', () => {
    expect(isQuickChat(0)).toBe(true);
    expect(isQuickChat(QUICK_CHATS.length - 1)).toBe(true);
    for (const bad of [-1, QUICK_CHATS.length, 1.5, '1', null, undefined, NaN]) expect(isQuickChat(bad)).toBe(false);
  });
});
