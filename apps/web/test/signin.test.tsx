// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace, back: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { SigninScreen } from '@/components/screens/Signin';
import { ProfileScreen } from '@/components/screens/Profile';
import { AuthError, freshAuth, loadAuth, requestCode, signOut, verifyCode } from '@/lib/auth';
import { plan, pushProfile, syncProfile } from '@/lib/cloud';
import { loadName, loadProfile, recordGame, saveColor, saveName } from '@/lib/profile';

const URL_ = 'https://demo.supabase.co';
type Call = { url: string; method: string; body: unknown; headers: Record<string, string> };
let calls: Call[];
let table: Record<string, unknown> | null; // the profiles row, if any
let verifyOk: boolean;

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const tokens = (ttl = 3600) => ({ access_token: 'acc', refresh_token: 'ref', expires_in: ttl, user: { id: 'u1', email: 'tunde@example.com' } });

beforeEach(() => {
  window.localStorage.clear(); push.mockClear(); replace.mockClear(); calls = []; table = null; verifyOk = true;
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL_); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url: input, method: init.method ?? 'GET', body, headers });
    if (input.endsWith('/auth/v1/otp')) return json({});
    if (input.endsWith('/auth/v1/verify')) return verifyOk ? json(tokens()) : json({ error_code: 'otp_expired' }, 403);
    if (input.includes('/auth/v1/token')) return json(tokens());
    if (input.endsWith('/auth/v1/logout')) return json({});
    if (input.includes('/rest/v1/profiles') && init.method === 'POST') { table = body; return new Response(null, { status: 201 }); }
    if (input.includes('/rest/v1/profiles')) return json(table ? [table] : []);
    return json({}, 404);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('auth', () => {
  it('asks for a code, signs in with it and remembers the session', async () => {
    await requestCode(' Tunde@Example.com ');
    expect(calls[0]).toMatchObject({ url: `${URL_}/auth/v1/otp`, body: { email: 'tunde@example.com', create_user: true } });
    expect(calls[0]!.headers.apikey).toBe('anon');
    const s = await verifyCode('tunde@example.com', '123 456');
    expect(calls[1]!.body).toEqual({ type: 'email', email: 'tunde@example.com', token: '123456' });
    expect(s.userId).toBe('u1');
    expect(loadAuth()?.email).toBe('tunde@example.com');
  });
  it('refuses bad input before calling the server, and explains server refusals', async () => {
    await expect(requestCode('nope')).rejects.toBeInstanceOf(AuthError);
    await expect(verifyCode('a@b.co', '12')).rejects.toBeInstanceOf(AuthError);
    expect(calls).toHaveLength(0);
    verifyOk = false;
    await expect(verifyCode('a@b.co', '123456')).rejects.toThrow(/expired/);
    expect(loadAuth()).toBeNull();
  });
  it('refreshes a token that is about to run out, and signs out', async () => {
    window.localStorage.setItem('lagos-tycoon:auth:v1', JSON.stringify({ accessToken: 'old', refreshToken: 'ref', expiresAt: Date.now() + 10_000, userId: 'u1', email: 'a@b.co' }));
    expect((await freshAuth())?.accessToken).toBe('acc');
    expect(calls[0]!.url).toContain('grant_type=refresh_token');
    await signOut();
    expect(loadAuth()).toBeNull();
    expect(calls.at(-1)!.url).toMatch(/logout$/);
  });
  it('does nothing when Supabase is not configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    expect(await freshAuth()).toBeNull();
    expect(await syncProfile()).toBe('offline');
    expect(calls).toHaveLength(0);
  });
});

describe('profile sync', () => {
  const signIn = async () => { await verifyCode('tunde@example.com', '123456'); calls.length = 0; };
  it('the record with more games is kept, never added together', () => {
    expect(plan({ games: 3 }, null)).toEqual({ push: true });
    expect(plan({ games: 3 }, { games: 5 })).toEqual({ push: false, pull: true });
    expect(plan({ games: 5 }, { games: 3 })).toEqual({ push: true });
    expect(plan({ games: 4 }, { games: 4 })).toEqual({ push: false, pull: false });
  });
  it('a first sign-in sends this phone\'s record up under the player\'s own id', async () => {
    saveName('Tunde'); saveColor('#D4468B'); recordGame('a', true); recordGame('b', false);
    await signIn();
    expect(await syncProfile()).toBe('pushed');
    expect(table).toMatchObject({ id: 'u1', name: 'Tunde', color: '#D4468B', games: 2, wins: 1 });
    expect(calls.find((c) => c.method === 'POST')!.headers.authorization).toBe('Bearer acc');
  });
  it('a new phone takes the bigger record and the name from the cloud', async () => {
    table = { id: 'u1', name: 'Tunde', color: '#2D4F9E', games: 10, wins: 4, since: '2026-01-05T00:00:00.000Z' };
    await signIn();
    expect(await syncProfile()).toBe('pulled');
    expect(loadProfile()).toMatchObject({ games: 10, wins: 4, color: '#2D4F9E' });
    expect(loadName()).toBe('Tunde');
  });
  it('a phone that already has a name keeps its own name and colour', async () => {
    saveName('Ife'); saveColor('#F28C28');
    table = { id: 'u1', name: 'Tunde', color: '#2D4F9E', games: 10, wins: 4, since: null };
    await signIn();
    await syncProfile();
    expect(loadName()).toBe('Ife');
    expect(loadProfile()).toMatchObject({ games: 10, color: '#F28C28' });
  });
  it('pushing while signed out does nothing', async () => { expect(await pushProfile()).toBe(false); expect(calls).toHaveLength(0); });
});

describe('sign-in screen', () => {
  it('email, then the code, then the profile', async () => {
    render(<SigninScreen />);
    const go = screen.getByText('Continue') as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'tunde@example.com' } });
    await act(async () => { fireEvent.click(screen.getByText('Continue')); });
    await waitFor(() => expect(screen.getByText(/We emailed a code to tunde@example.com/)).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText('123456'), { target: { value: '654321' } });
    await act(async () => { fireEvent.click(screen.getByText('Sign in')); });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/profile'));
    expect(loadAuth()?.userId).toBe('u1');
  });
  it('shows a wrong or expired code as a message, and stays put', async () => {
    verifyOk = false;
    render(<SigninScreen />);
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'a@b.co' } });
    await act(async () => { fireEvent.click(screen.getByText('Continue')); });
    fireEvent.change(await screen.findByPlaceholderText('123456'), { target: { value: '111111' } });
    await act(async () => { fireEvent.click(screen.getByText('Sign in')); });
    expect((await screen.findByRole('alert')).textContent).toMatch(/expired/);
    expect(push).not.toHaveBeenCalled();
  });
  it('says so when sign-in is not switched on, and guests can always go back', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    render(<SigninScreen />);
    expect(screen.getByText(/not switched on/)).toBeTruthy();
  });
  it('Play as guest goes home', () => {
    render(<SigninScreen />);
    expect(screen.getByText('Play as guest').getAttribute('href')).toBe('/tycoon');
  });
});

describe('profile screen with sign-in', () => {
  it('offers to save progress when signed out, and shows the account with Sign out when signed in', async () => {
    const a = render(<ProfileScreen />);
    expect(await screen.findByText('Save your progress')).toBeTruthy();
    a.unmount();
    await verifyCode('tunde@example.com', '123456');
    render(<ProfileScreen />);
    expect(await screen.findByText('tunde@example.com')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText('Sign out')); });
    expect(loadAuth()).toBeNull();
  });
});
