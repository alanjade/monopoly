// A tournament on a laptop host, over real HTTP and sockets: create, join, start, play the match room, and a champion.
// Tournaments run on the Node host only (the Worker needs Supabase accounts). Organiser tickets are named so the run can tell
// an organiser from a player:
//   TOURNAMENT_ADMINS=lan:organiser-0001 npm run host -w @lagos/rooms     then: npm run e2e:tournament -w @lagos/rooms
const WS = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const HTTP = WS.replace(/^ws/, 'http').replace(/\/room$/, '');
const name = `t-${Math.random().toString(36).slice(2, 8)}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const ORG = 'lan:organiser-0001', BOB = 'lan:player-bob-0002', CAT = 'lan:player-cat-0003';
const call = async (action, ticket, body) => {
  const res = await fetch(`${HTTP}/tournament/${name}${action ? `/${action}` : ''}`, {
    method: action ? 'POST' : 'GET', headers: { ...(ticket ? { authorization: `Bearer ${ticket}` } : {}), ...(action ? { 'content-type': 'application/json' } : {}) }, ...(action ? { body: JSON.stringify(body ?? {}) } : {}),
  });
  return { status: res.status, body: await res.json() };
};
const open = (code, hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${WS}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ ws, log, send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});

ok((await call('', ORG)).status === 404, 'a tournament nobody made is not found');
ok((await call('create', null, { game: 'draughts' })).status === 401, 'a request with no ticket is told to sign in');
ok((await call('create', BOB, { game: 'draughts' })).body.error === 'not_allowed', 'a player who is not an organiser cannot create');
const made = await call('create', ORG, { title: 'Venue Open', game: 'draughts', mode: 'naija' });
ok(made.status === 200 && made.body.admin === true && made.body.mode === 'naija', 'the organiser creates a Naija Draughts tournament');
ok((await call('create', ORG, { game: 'draughts' })).body.error === 'exists', 'the same name cannot be made twice');
ok((await call('join', ORG, { name: 'Tunde' })).status === 200 && (await call('join', BOB, { name: 'Amaka' })).status === 200, 'two people join');
ok((await call('start', BOB)).body.error === 'not_allowed', 'a player cannot start it');
const list = await (await fetch(`${HTTP}/tournaments`)).json();
ok(list.tournaments.some((t) => t.name === name && t.players === 2 && t.state === 'signup'), 'it is in the public list while open');
const started = await call('start', ORG);
ok(started.status === 200 && started.body.rounds.length === 1, 'the organiser starts it: one round, one match');
const mine = (v) => v.rounds[0][0];
const org = (await call('', ORG)).body, bob = (await call('', BOB)).body, cat = (await call('', CAT)).body;
ok(mine(org).room && mine(org).room === mine(bob).room && mine(org).due > Date.now() - 5000, 'both players get the match room and a deadline');
ok(mine(cat).room === null && mine(cat).due === null, 'someone outside the match gets neither');
ok(Math.abs(org.now - Date.now()) < 2000, 'the reply carries the server clock');

const room = mine(org).room;
const a = await open(room, { t: 'hello', name: 'whatever', game: 'draughts', auth: ORG });
const b = await open(room, { t: 'hello', name: 'whatever', game: 'draughts', auth: BOB });
const c = await open(room, { t: 'hello', name: 'Intruder', game: 'draughts', auth: CAT });
await wait(1500);
ok(c.last('error') !== undefined && c.last('welcome') === undefined, 'a player who is not in the match is turned away from its room');
const g = a.last('dstate')?.g;
ok(g !== undefined && g.board.length === 100, 'the game starts by itself on a 10×10 board (Naija)');
ok(a.last('dstate')?.seats.map((s) => s.name).sort().join() === 'Amaka,Tunde', 'the seats carry the names given when joining, not the ones typed at the door');
ok((await fetch(`${HTTP}/tournaments`).then((r) => r.json())).tournaments.find((t) => t.name === name)?.state === 'playing', 'the list says it is being played');

b.send({ t: 'resign' }); await wait(1200);
const done = (await call('', BOB)).body;
ok(done.champion === 0, 'when Amaka resigns, Tunde is the champion');
ok((await fetch(`${HTTP}/tournaments`).then((r) => r.json())).tournaments.find((t) => t.name === name)?.state === 'done', 'the list says it is finished');
process.exit(process.exitCode ?? 0);
