// Online Ludo over real sockets: two players, turns, a bad move, then one resigns.
//   npm run host -w @lagos/rooms   (or wrangler dev)   then: npm run e2e:ludo -w @lagos/rooms
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const rand = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (code, hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ ws, log, send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

const code = rand();
const a = await open(code, { t: 'hello', name: 'Tunde', create: true, game: 'ludo' });
const b = await open(code, { t: 'hello', name: 'Amaka' });
await wait(300);
ok(a.last('lobby')?.lobby.game === 'ludo' && a.last('lobby').lobby.max === 4, 'the lobby says it is a Ludo room for up to 4');
b.send({ t: 'ready', ready: true }); await wait(200);
a.send({ t: 'start', mode: 'flex' }); await wait(300);
let g = a.last('lstate')?.g;
ok(g && g.mode === 'flex' && g.hands.length === 2 && g.turn === 0, 'the game starts in the mode the host picked, with the host to move');
b.send({ t: 'lroll' }); await wait(200);
ok(b.last('error')?.code === 'not_your_turn', 'the other player cannot roll out of turn');
a.send({ t: 'lroll' }); await wait(200);
g = b.last('lstate').g;
ok(g.dice && g.dice.length === 1 && g.dice[0] >= 1 && g.dice[0] <= 6, `the host rolled a ${g.dice} and both players see it`);
// Play on: the one to move rolls; a usable roll is played on the first piece the die fits; an unusable one passes by itself.
const players = [a, b];
let steps = 0;
for (let i = 0; i < 80; i++) {
  g = a.last('lstate').g;
  const p = players[g.hands.findIndex((h) => h.includes(g.turn))];
  if (g.dice === null) { p.send({ t: 'lroll' }); await wait(120); continue; }
  const die = g.left[0];
  const seat = g.hands.find((h) => h.includes(g.turn)).find((s) => g.pieces[s].some((pos) => (pos === -1 ? die === 6 : pos !== 56 && pos + die <= 56)));
  const piece = seat === undefined ? -1 : g.pieces[seat].findIndex((pos) => (pos === -1 ? die === 6 : pos !== 56 && pos + die <= 56));
  if (piece >= 0) { p.send({ t: 'lmove', seat, piece, die }); steps++; await wait(120); } else await wait(1300);
}
ok(steps >= 1, `players made ${steps} moves and the room kept up`);
b.send({ t: 'resign' }); await wait(300);
ok(a.last('lstate').g.winner === 0, 'when one player resigns the other wins');
process.exit(process.exitCode ?? 0);
