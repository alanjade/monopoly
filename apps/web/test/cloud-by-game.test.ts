// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { pushProfile, syncProfile } from '@/lib/cloud';
import { loadProfile, recordGame } from '@/lib/profile';

vi.mock('@/lib/auth', () => ({ freshAuth: async () => ({ userId: 'u1', accessToken: 't' }), supabase: () => ({ url: 'http://db', key: 'k' }) }));
afterEach(() => { vi.unstubAllGlobals(); window.localStorage.clear(); });

const remote = (extra: object) => ({ name: 'Tunde', color: '#0B6B3A', games: 3, wins: 2, since: null, ...extra });
/** A fake table; `old` is one without the games_by_kind column. */
function table(row: object | null, old = false) {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (old && 'games_by_kind' in body) return new Response('', { status: 400 });
      posts.push(body);
      return new Response(null, { status: 201 });
    }
    if (old && url.includes('games_by_kind')) return new Response('', { status: 400 });
    return Response.json(row ? [row] : []);
  }));
  return posts;
}

it('sends the record of each game', async () => {
  recordGame('a', true, 'ayo');
  const posts = table(null);
  expect(await pushProfile()).toBe(true);
  expect(posts[0]!.games_by_kind).toEqual({ ayo: { games: 1, wins: 1 } });
});

it('brings it down to a new phone', async () => {
  table(remote({ games_by_kind: { ludo: { games: 3, wins: 2 } } }));
  expect(await syncProfile()).toBe('pulled');
  expect(loadProfile().by).toEqual({ ludo: { games: 3, wins: 2 } });
});

it('fills in the split when the totals already agree', async () => {
  recordGame('a', true, 'ayo');
  const posts = table(remote({ games: 1, wins: 1, games_by_kind: {} }));
  expect(await syncProfile()).toBe('pushed');
  expect(posts).toHaveLength(1);
});

it('still syncs totals to a table without the column', async () => {
  recordGame('a', true, 'ayo');
  const posts = table(null, true);
  expect(await syncProfile()).toBe('pushed');
  expect(posts[0]).toMatchObject({ games: 1, wins: 1 });
  expect(posts[0]).not.toHaveProperty('games_by_kind');
});
