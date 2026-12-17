// Online Snakes and Ladders over real sockets: three players, rolls in turn, a refused roll, a resignation, then a finished game and a rematch.
//   npm run host -w @lagos/rooms   (or wrangler dev)   then: npm run e2e:snakes -w @lagos/rooms
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

const a = await open({ t: 'hello', name: 'Tunde', create: true, game: 'snakes' }); await wait(200);
const b = await open({ t: 'hello', name: 'Amaka' }); await wait(200);
const c = await open({ t: 'hello', name: 'Chidi' }); await wait(300);
ok(a.last('lobby')?.lobby.game === 'snakes' && a.last('lobby').lobby.max === 4, 'the lobby says it is a Snakes and Ladders room for up to four');
b.send({ t: 'ready', ready: true }); c.send({ t: 'ready', ready: true }); await wait(200);
a.send({ t: 'start' }); await wait(300);

const ids = a.last('sstate').seats.map((s) => s.id);
const players = new Map([[a.last('welcome').id, a], [b.last('welcome').id, b], [c.last('welcome').id, c]]);
const game = () => a.last('sstate').g;
const mover = () => players.get(ids[game().turn]);

ok(game().pos.length === 3, 'a counter for each of the three players');
players.get(ids[(game().turn + 1) % 3]).send({ t: 'sroll' }); await wait(200);
ok(players.get(ids[(game().turn + 1) % 3]).last('error')?.code === 'not_your_turn', 'a roll out of turn is refused');
const before = JSON.stringify(game());
mover().send({ t: 'sroll', die: 6 }); await wait(200);
ok(JSON.stringify(game()) !== before && game().last.die >= 1 && game().last.die <= 6, 'the room rolls the die and moves a counter');
ok(JSON.stringify(game()) === JSON.stringify(c.last('sstate').g), 'everyone sees the same board');

// Play on, then one player resigns and is skipped.
for (let i = 0; i < 12 && game().winner === null; i++) { mover().send({ t: 'sroll' }); await wait(60); }
const quitter = ids[2];
if (game().winner === null) {
  c.send({ t: 'resign' }); await wait(300);
  ok(game().out?.[2] === true, 'a player who resigns is marked out');
  let skipped = true;
  for (let i = 0; i < 30 && game().winner === null; i++) { if (game().turn === 2) skipped = false; mover().send({ t: 'sroll' }); await wait(40); }
  ok(skipped, 'a seat that resigned never gets a turn');
}
// Play to the end so the game is won.
for (let i = 0; i < 600 && game().winner === null; i++) { mover().send({ t: 'sroll' }); await wait(15); }
ok(game().winner !== null && game().winner !== 2, 'the game finishes with a winner who is still in it');
a.send({ t: 'rematch' }); await wait(200); b.send({ t: 'rematch' }); await wait(300);
ok(game().winner === null && game().pos.length === 2 && a.last('sstate').seats.every((s) => s.id !== quitter), 'the two who stayed ask and a new game starts without the one who left');
process.exit(process.exitCode ?? 0);
