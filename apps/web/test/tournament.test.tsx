// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tournamentService as service } from '@lagos/engine';

let query = 'name=lagos-open';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }), useSearchParams: () => new URLSearchParams(query) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const cues: string[] = [];
vi.mock('@/lib/sound', () => ({ playCue: (c: string) => { cues.push(c); } }));

import { TournamentScreen } from '@/components/screens/Tournament';
import { callTournament, cleanTournamentName, isTournamentName } from '@/lib/tournament';

/** A stand-in for the rooms server that runs the real tournament rules. The bearer token is the account id. */
let event: service.Event | null;
let clockOffset = 0; // how far the server's clock is from this phone's
let lanAdmin = false; // a laptop host: any phone with a ticket is an organiser
let auths: string[] = [];
let calls: string[];
let listReply: service.Summary[] | null;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

function signIn(userId: string) {
  window.localStorage.setItem('lagos-tycoon:auth:v1', JSON.stringify({ accessToken: userId, refreshToken: 'r', expiresAt: Date.now() + 3_600_000, userId, email: `${userId}@example.com` }));
}

beforeEach(() => {
  cues.length = 0; window.localStorage.clear(); query = 'name=lagos-open'; event = null; clockOffset = 0; lanAdmin = false; auths = []; calls = []; listReply = null;
  vi.stubEnv('NEXT_PUBLIC_ROOMS_URL', 'wss://rooms.example.workers.dev'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://demo.supabase.co'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/tournaments')) calls.push('GET list');
    if (url.endsWith('/tournaments')) return listReply === null ? json({}, 404) : json({ tournaments: listReply });
    const action = url.split('/tournament/lagos-open')[1]?.replace(/^\//, '') ?? '';
    calls.push(`${init.method ?? 'GET'} ${action}`);
    const user = String((init.headers as Record<string, string> | undefined)?.authorization ?? '').replace(/^Bearer\s+/i, '') || null;
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const admin = user === 'u1' || (lanAdmin && String(user).startsWith('lan:'));
    if (user) auths.push(user);
    if (init.method === 'POST' && !user) return json({ error: 'sign_in' }, 401);
    try {
      if (action === 'create') { if (event) return json({ error: 'exists' }, 409); event = service.newEvent(body); }
      else if (!event) return json({ error: 'not_found', admin }, 404);
      else if (action === 'join') event = service.register(event, user!, body.name);
      else if (action === 'leave') event = service.withdraw(event, user!);
      else if (action === 'start') event = service.start(event, Date.now(), () => 0.25);
    } catch (e) { if (e instanceof service.TournamentError) return json({ error: e.code }, 409); throw e; }
    return json({ ...service.publicView(event!, user), admin, now: Date.now() + clockOffset });
  }));
});
afterEach(() => { vi.useRealTimers(); cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('tournament names', () => {
  it('cleans what is typed and checks it like the server does', () => {
    expect(cleanTournamentName('  Lagos Open ')).toBe('lagos-open');
    expect(isTournamentName('lagos-open')).toBe(true);
    expect(['ab', 'Lagos', 'has_underscore', 'x'.repeat(33)].some(isTournamentName)).toBe(false);
  });
  it('reports a server problem as a code instead of throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await callTournament('lagos-open')).toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('the tournament screen', () => {
  it('asks for a name when the address has none', () => {
    query = '';
    render(<TournamentScreen />);
    expect((screen.getByRole('button', { name: 'Open' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('lagos-open'), { target: { value: 'Lagos Open' } });
    expect((screen.getByRole('button', { name: 'Open' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('lists the tournaments on the name page, each linking to its own page', async () => {
    query = '';
    listReply = [{ name: 'lagos-open', title: 'Lagos Open', game: 'whot', players: 5, state: 'signup' }, { name: 'ikeja-cup', title: 'Ikeja Cup', game: 'draughts', players: 8, state: 'done' }];
    render(<TournamentScreen />);
    const link = (await screen.findByText('Lagos Open')).closest('a')!;
    expect(link.getAttribute('href')).toBe('/tournament?name=lagos-open');
    expect(link.textContent).toContain('Open to join');
    expect(link.textContent).toContain('Players: 5');
    expect(screen.getByText('Ikeja Cup').closest('a')!.textContent).toContain('Finished');
  });

  it('shows no list at all when the server has none, and says so when it is empty', async () => {
    query = '';
    render(<TournamentScreen />);
    await waitFor(() => expect(calls).toContain('GET list'));
    await new Promise((r) => setTimeout(r, 20)); // let the reply land
    expect(screen.queryByText('No tournaments yet.')).toBeNull();
    cleanup();
    listReply = [];
    render(<TournamentScreen />);
    expect(await screen.findByText('No tournaments yet.')).not.toBeNull();
  });

  it('lets a signed-in player create it, join it and see the list of players', async () => {
    signIn('u1');
    render(<TournamentScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create this tournament' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Join' }));
    expect(await screen.findByRole('button', { name: 'Leave' })).not.toBeNull();
    expect(screen.getByText(/\(you\)/)).not.toBeNull();
    expect((screen.getByRole('button', { name: 'Start the tournament' }) as HTMLButtonElement).disabled).toBe(true);
    expect(calls).toContain('POST create');
    expect(calls).toContain('POST join');
  });

  it('lets the organiser pick the Draughts mode, and shows it on the tournament', async () => {
    signIn('u1');
    render(<TournamentScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Naija 10×10' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create this tournament' }));
    expect(await screen.findByText(/Draughts · Naija 10×10/)).not.toBeNull();
    expect(event?.mode).toBe('naija');
  });

  it('needs no account on a laptop host: the phone\u2019s own ticket stands in', async () => {
    vi.stubEnv('NEXT_PUBLIC_ROOMS_URL', ''); // no server named: the page assumes one on this machine, as `npm run host` does
    lanAdmin = true; // no sign-in at all
    render(<TournamentScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create this tournament' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Join' }));
    expect(await screen.findByRole('button', { name: 'Leave' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Start the tournament' })).not.toBeNull();
    expect(auths.length).toBeGreaterThan(2);
    expect(auths.every((a) => /^lan:[a-z0-9]{16}$/.test(a) && a === auths[0])).toBe(true); // one ticket, kept
    expect(window.localStorage.getItem('lagos-tycoon:lan-ticket')).toBe(auths[0]);
  });

  it('offers Create and Start only to organisers', async () => {
    signIn('u2');
    render(<TournamentScreen />);
    await waitFor(() => expect(screen.getByText('There is no tournament with that name yet.')).not.toBeNull());
    expect(screen.queryByRole('button', { name: 'Create this tournament' })).toBeNull();
    cleanup();
    event = service.newEvent({ game: 'draughts' });
    render(<TournamentScreen />);
    await screen.findByRole('button', { name: 'Join' });
    expect(screen.queryByRole('button', { name: 'Start the tournament' })).toBeNull();
  });

  it('sends a guest to sign in rather than letting them join', async () => {
    event = service.newEvent({ title: 'Lagos Open', game: 'draughts' });
    render(<TournamentScreen />);
    expect(await screen.findByRole('heading', { name: 'Lagos Open' })).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/signin');
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
  });

  it('draws the bracket after the start and links the player to their own match room only', async () => {
    signIn('u1');
    event = service.newEvent({ title: 'Lagos Open', game: 'draughts' });
    event = service.register(service.register(event, 'u1', 'Tunde'), 'u2', 'Ada');
    event = service.register(event, 'u3', 'Chidi');
    event = service.start(event, Date.now(), () => 0.25);
    render(<TournamentScreen />);
    expect(await screen.findByRole('heading', { name: 'Semi-final' })).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Final' })).not.toBeNull();
    expect(screen.getByText('Bye')).not.toBeNull(); // three players: someone goes straight through
    expect(screen.getByText(/Draughts: win one game/)).not.toBeNull();
    const rooms = Object.values(event.pairings).map((p) => p.room);
    const hrefs = new Set(screen.getAllByRole('link', { name: 'Play your match' }).map((a) => a.getAttribute('href')));
    // The big button and the match card point at the same room, and the link names the game so the right table opens.
    expect(hrefs.size).toBe(1);
    const [href] = [...hrefs];
    expect(href).toMatch(/^\/room\?code=[A-Z0-9]{6}&game=draughts$/);
    expect(rooms.some((r) => href === `/room?code=${r}&game=draughts`)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
  });

  it('names the champion once the last match is decided', async () => {
    signIn('u2');
    event = service.newEvent({ game: 'draughts' });
    event = service.register(service.register(event, 'u1', 'Tunde'), 'u2', 'Ada');
    event = service.start(event, Date.now(), () => 0.25);
    const key = Object.keys(event.pairings)[0]!;
    event = service.result(event, key, 'u2', Date.now(), () => 0.25);
    render(<TournamentScreen />);
    expect(await screen.findByText('You are the champion!')).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Play your match' })).toBeNull();
  });

  it('shows the server\u2019s refusal as text when the tournament started while the page was open', async () => {
    signIn('u3');
    event = service.newEvent({ game: 'draughts' });
    event = service.register(service.register(event, 'u1', 'A'), 'u2', 'B');
    render(<TournamentScreen />);
    const join = await screen.findByRole('button', { name: 'Join' });
    event = service.start(event, Date.now(), () => 0.5); // the organiser starts it before u3 taps
    fireEvent.click(join);
    expect((await screen.findByRole('alert')).textContent).toBe('This tournament has already started.');
  });

  it('tells a player their match is ready and how long they have to come', async () => {
    signIn('u1');
    event = service.newEvent({ game: 'draughts' });
    event = service.start(service.register(service.register(event, 'u1', 'A'), 'u2', 'B'), Date.now(), () => 0.25);
    render(<TournamentScreen />);
    expect((await screen.findByText('Your match is ready')).closest('[role=status]')!.textContent).toMatch(/within [23]:\d\d or you lose the match/);
    expect(cues).toEqual([]); // already ready when the page opened: not news
    await waitFor(() => expect(document.title).toContain('Your match is ready'));
  });

  it('counts down by the server\u2019s clock when the phone\u2019s clock is ten minutes fast', async () => {
    signIn('u1');
    clockOffset = -10 * 60_000; // the server is ten minutes behind the phone
    event = service.newEvent({ game: 'draughts' });
    event = service.start(service.register(service.register(event, 'u1', 'A'), 'u2', 'B'), Date.now() + clockOffset, () => 0.25);
    render(<TournamentScreen />);
    expect((await screen.findByText('Your match is ready')).closest('[role=status]')!.textContent).toMatch(/within [23]:\d\d or you lose the match/);
  });

  it('plays a sound when a match becomes ready while the page is open', async () => {
    // Three players: one goes straight to round two and waits there for the other match to finish.
    event = service.newEvent({ game: 'draughts' });
    event = service.start(['u1', 'u2', 'u3'].reduce((e, id) => service.register(e, id, id), event), Date.now(), () => 0.25);
    const first = event.bracket!.rounds[0]!;
    const waiting = first.find((m) => m.players[1] === null)!.players[0]!;
    const playing = first.find((m) => m.players[1] !== null)!;
    signIn(waiting);
    render(<TournamentScreen />);
    await screen.findByRole('heading', { name: 'Final' }); // the first look has landed
    expect(screen.queryByText('Your match is ready')).toBeNull();
    const key = Object.keys(event.pairings)[0]!;
    event = service.result(event, key, playing.players[0]!, Date.now(), () => 0.25);
    // The page looks again every 5 seconds on its own.
    await screen.findByText('Your match is ready', {}, { timeout: 8000 });
    expect(cues).toEqual(['cash']);
  }, 15000);

  it('shows Whot! tables, the player\u2019s own room, and the places once it is over', async () => {
    signIn('u1');
    event = service.newEvent({ title: 'Lagos Open', game: 'whot' });
    event = service.start(['u1', 'u2', 'u3'].reduce((e, id) => service.register(e, id, id.toUpperCase()), event), Date.now(), () => 0.25);
    render(<TournamentScreen />);
    expect(await screen.findByRole('heading', { name: 'Round 1' })).not.toBeNull();
    expect(screen.getByText(/Whot!: each round/)).not.toBeNull();
    expect((await screen.findByText('Your match is ready')).closest('[role=status]')!.textContent).toMatch(/Come to the table within [23]:\d\d or you are out/);
    const href = screen.getAllByRole('link', { name: 'Play your match' })[0]!.getAttribute('href');
    expect(href).toBe(`/room?code=${Object.values(event.pairings)[0]!.room}&game=whot`);
    expect(screen.queryByText(/Final places/)).toBeNull();
    // Table result: u3 first, u1 second, u2 last and out. Then the two left play a final, which u1 wins.
    event = service.tableResult(event, '0:0', ['u3', 'u1', 'u2'], Date.now(), () => 0.25);
    event = service.tableResult(event, '1:0', ['u1', 'u3'], Date.now(), () => 0.25);
    expect(await screen.findByText('You are the champion!', {}, { timeout: 8000 })).not.toBeNull();
    const places = screen.getByTestId('places').textContent!;
    expect(places).toMatch(/Place 1 · U1/);
    expect(places).toMatch(/Place 2 · U3/);
    expect(places).toMatch(/Place 3 · U2/);
    expect(screen.getByRole('heading', { name: 'Final' })).not.toBeNull();
    expect(screen.getByTestId('table-0-0').textContent).toMatch(/1\. U32\. U1 \(you\)3\. U2out/);
  }, 15000);
});
