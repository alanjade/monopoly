// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { ProfileScreen } from '@/components/screens/Profile';
import { AuthError, deleteAccount, loadAuth } from '@/lib/auth';
import { loadProfile, recordGame, saveName } from '@/lib/profile';

const URL_ = 'https://demo.supabase.co';
type Call = { url: string; method: string; headers: Record<string, string> };
let calls: Call[];
let rpc: () => Response | Promise<Response>;

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const signIn = () => window.localStorage.setItem('lagos-tycoon:auth:v1', JSON.stringify({ accessToken: 'acc', refreshToken: 'ref', expiresAt: Date.now() + 3_600_000, userId: 'u1', email: 'tunde@example.com' }));

beforeEach(() => {
  window.localStorage.clear(); calls = []; rpc = () => new Response(null, { status: 204 });
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL_); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    calls.push({ url: input, method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string> });
    if (input.endsWith('/rest/v1/rpc/delete_my_account')) return rpc();
    if (input.includes('/rest/v1/profiles')) return json([]);
    return json({}, 404);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('deleteAccount', () => {
  it('asks the server to delete the caller, then signs out on this phone and keeps the local record', async () => {
    signIn(); saveName('Tunde'); recordGame('a', true);
    await deleteAccount();
    const c = calls.find((x) => x.url.endsWith('/rpc/delete_my_account'))!;
    expect(c.method).toBe('POST');
    expect(c.headers.authorization).toBe('Bearer acc');
    expect(c.headers.apikey).toBe('anon');
    expect(loadAuth()).toBeNull();
    expect(loadProfile().games).toBe(1);
  });

  it('stays signed in when the server refuses, and says why', async () => {
    signIn();
    rpc = () => json({ message: 'nope' }, 403);
    await expect(deleteAccount()).rejects.toMatchObject({ key: 'auth.failed' });
    rpc = () => json({}, 503);
    await expect(deleteAccount()).rejects.toMatchObject({ key: 'auth.server' });
    rpc = () => { throw new TypeError('offline'); };
    await expect(deleteAccount()).rejects.toMatchObject({ key: 'auth.network' });
    expect(loadAuth()).not.toBeNull();
  });

  it('does nothing for someone who is not signed in', async () => {
    await expect(deleteAccount()).rejects.toBeInstanceOf(AuthError);
    expect(calls.some((x) => x.url.includes('delete_my_account'))).toBe(false);
  });
});

describe('Profile: Delete account', () => {
  it('is only offered to a signed-in player', async () => {
    render(<ProfileScreen />);
    await screen.findByRole('link', { name: 'Back' }); // the screen has loaded
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
  });

  it('asks first, can be cancelled, and then deletes and signs out', async () => {
    signIn();
    render(<ProfileScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    expect(screen.getByText(/cannot be undone/)).toBeTruthy();
    expect(calls.some((x) => x.url.includes('delete_my_account'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/cannot be undone/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete my account' }));
    await waitFor(() => expect(screen.queryByText('tunde@example.com')).toBeNull());
    expect(calls.filter((x) => x.url.includes('delete_my_account'))).toHaveLength(1);
    expect(loadAuth()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
  });

  it('shows the problem and keeps the account when it fails', async () => {
    signIn(); rpc = () => json({}, 503);
    render(<ProfileScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete my account' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/server had a problem/);
    expect(screen.getByText('tunde@example.com')).toBeTruthy();
    expect(loadAuth()).not.toBeNull();
  });
});
