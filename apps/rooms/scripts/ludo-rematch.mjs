// Online Ludo over real sockets: a resignation keeps every player on their own colour, then a rematch.
//   npm run host -w @lagos/rooms   (or wrangler dev)   then: npm run e2e:ludo-rematch -w @lagos/rooms
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

const a = await open({ t: 'hello', name: 'Tunde', create: true, game: 'ludo' });
await wait(200);
const b = await open({ t: 'hello', name: 'Amaka' });
const c = await open({ t: 'hello', name: 'Chidi' });
await wait(300);
b.send({ t: 'ready', ready: true }); c.send({ t: 'ready', ready: true }); await wait(200);
a.send({ t: 'start' }); await wait(300);
const idC = c.last('welcome').id;
a.send({ t: 'resign' }); await wait(300);
let s = b.last('lstate');
ok(s.seats.length === 2 && s.g.hands.length === 2 && s.seats[1].id === idC, 'after a resignation the seats still match the hands');
const onTurn = s.g.hands.findIndex((h) => h.includes(s.g.turn));
[b, c][onTurn].send({ t: 'lroll' }); await wait(200);
ok([b, c][onTurn].last('error') === undefined, 'the player on turn can roll');
b.send({ t: 'resign' }); await wait(300);
s = c.last('lstate');
ok(s.g.winner !== null && s.seats.length === 1 && s.seats[0].id === idC, 'the last player left is named the winner');

// A two-player room, finished by resignation, then played again.
const code2 = code.split('').reverse().join('');
const join = (hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code2}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t), close: () => ws.close() }); };
});
const d = await join({ t: 'hello', name: 'Ife', create: true, game: 'ludo' });
await wait(200);
const e = await join({ t: 'hello', name: 'Uche' });
await wait(200);
e.send({ t: 'ready', ready: true }); await wait(200);
d.send({ t: 'start' }); await wait(300);
d.send({ t: 'rematch' }); await wait(200);
ok(d.last('error')?.code === 'bad_request', 'no rematch while the game is on');
d.send({ t: 'resign' }); await wait(300);
ok(e.last('lstate').g.winner !== null, 'the game is over');
e.send({ t: 'rematch' }); await wait(300);
ok(e.last('error')?.code === 'bad_request', 'no rematch once the other player has given up and gone');
process.exit(process.exitCode ?? 0);
