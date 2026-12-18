// A Whot! "last place out" tournament on a laptop host, over real HTTP and sockets: three players at one table, two resign,
// the two left play a final in a new room, and the loser resigns. Start the host first:
//   TOURNAMENT_ADMINS=lan:organiser-0001 npm run host -w @lagos/rooms     then: npm run e2e:tournament-table -w @lagos/rooms
const WS = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const HTTP = WS.replace(/^ws/, 'http').replace(/\/room$/, '');
const name = `w-${Math.random().toString(36).slice(2, 8)}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const ORG = 'lan:organiser-0001', BOB = 'lan:player-bob-0002', CAT = 'lan:player-cat-0003';
const call = async (action, ticket, body) => {
  const res = await fetch(`${HTTP}/tournament/${name}${action ? `/${action}` : ''}`, {
    method: action ? 'POST' : 'GET', headers: { ...(ticket ? { authorization: `Bearer ${ticket}` } : {}), ...(action ? { 'content-type': 'application/json' } : {}) }, ...(action ? { body: JSON.stringify(body ?? {}) } : {}),
  });
  return { status: res.status, body: await res.json() };
};
const open = (code, auth) => new Promise((resolve) => {
  const ws = new WebSocket(`${WS}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', name: 'x', game: 'whot', auth })); resolve({ ws, log, send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});
const table = (v, r = 0) => v.tables[r][0];

ok((await call('create', ORG, { title: 'Table Open', game: 'whot' })).status === 200, 'the organiser creates a Whot! tournament');
for (const [t, n] of [[ORG, 'Tunde'], [BOB, 'Amaka'], [CAT, 'Bisi']]) await call('join', t, { name: n });
const started = (await call('start', ORG)).body;
ok(started.format === 'table' && started.rounds === null && started.tables.length === 1 && table(started).players.length === 3, 'it starts as one table of three');
ok(table(started).room && table(started).room === table((await call('', BOB)).body).room, 'the players get the table room');

const room = table(started).room;
const [a, b, c] = [await open(room, ORG), await open(room, BOB), await open(room, CAT)];
await wait(1500);
ok(a.last('wstate')?.v.counts.length === 3, 'the game starts by itself with three seats');
b.send({ t: 'resign' }); await wait(300); c.send({ t: 'resign' }); await wait(1500);
const mid = (await call('', ORG)).body;
ok(mid.tables.length === 2 && table(mid, 0).ranking[0] === 0, 'the table is ranked, with the player left in first');
const final = table(mid, 1);
ok(final.players.length === 2 && final.players.includes(0) && final.room && final.room !== room, 'the two left get a new table in a new room');
const [fa, fb] = [await open(final.room, ORG), await open(final.room, final.players.includes(1) ? BOB : CAT)];
await wait(1500);
fb.send({ t: 'resign' }); await wait(1500);
const done = (await call('', ORG)).body;
ok(done.champion === 0 && done.places?.length === 3 && done.places.find((p) => p.player === 0).place === 1, 'the champion and the final places are shown');
process.exit(process.exitCode ?? 0);
