// Online Ayò over real sockets: two players, turns, a bad move, several moves, then a resignation and a rematch.
//   npm run host -w @lagos/rooms   (or wrangler dev)   then: npm run e2e:ayo -w @lagos/rooms
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

const a = await open({ t: 'hello', name: 'Tunde', create: true, game: 'ayo' });
await wait(200);
const b = await open({ t: 'hello', name: 'Amaka' });
await wait(300);
ok(a.last('lobby')?.lobby.game === 'ayo' && a.last('lobby').lobby.max === 2, 'the lobby says it is an Ayò room for two');
const c = await open({ t: 'hello', name: 'Late' }); await wait(200);
ok(c.last('error')?.code === 'full', 'a third player is turned away');
b.send({ t: 'ready', ready: true }); await wait(200);
a.send({ t: 'start' }); await wait(300);
const ids = a.last('astate').seats.map((s) => s.id);
const players = new Map([[a.last('welcome').id, a], [b.last('welcome').id, b]]);
const game = () => a.last('astate').g;
const mover = () => players.get(ids[game().turn]);

players.get(ids[1]).send({ t: 'amove', pit: 6 }); await wait(200);
ok(players.get(ids[1]).last('error')?.code === 'not_your_turn', 'the other player cannot move out of turn');
mover().send({ t: 'amove', pit: 7 }); await wait(200);
ok(mover().last('error')?.code === 'bad_request', 'sowing the other row is refused');

// Each mover tries their own houses, in turn, until one is accepted.
let played = 0;
for (let i = 0; i < 20 && game().winner === null && !game().draw; i++) {
  const before = JSON.stringify(game());
  for (let k = 0; k < 6 && JSON.stringify(game()) === before; k++) { mover().send({ t: 'amove', pit: game().turn * 6 + ((i + k) % 6) }); await wait(70); }
  if (JSON.stringify(game()) !== before) played++;
}
const total = game().pits.reduce((n, x) => n + x, 0) + game().store[0] + game().store[1];
ok(played > 5 && total === 48 && JSON.stringify(game()) === JSON.stringify(b.last('astate').g), `${played} moves were played, all 48 seeds are there and both players agree`);
if (game().winner === null && !game().draw) { a.send({ t: 'resign' }); await wait(300); ok(game().resigned === true, 'when one player resigns the other wins'); }
a.send({ t: 'rematch' }); await wait(200); b.send({ t: 'rematch' }); await wait(300);
ok(game().winner === null && game().last === null && a.last('astate').seats[0].id === ids[1], 'both ask and a new game starts with sides swapped');
process.exit(process.exitCode ?? 0);
