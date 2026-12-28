// Online Tic-tac-toe over real sockets: the host picks a mode, two players play it out, then a resignation and a rematch.
//   npm run host -w @lagos/rooms   (or wrangler dev)   then: npm run e2e:tictactoe -w @lagos/rooms
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

const a = await open({ t: 'hello', name: 'Tunde', create: true, game: 'tictactoe' });
await wait(200);
const b = await open({ t: 'hello', name: 'Amaka' });
await wait(300);
ok(a.last('lobby')?.lobby.game === 'tictactoe' && a.last('lobby').lobby.max === 2, 'the lobby is a Tic-tac-toe room for two');
a.send({ t: 'xmode', mode: 'big' }); await wait(200);
ok(b.last('lobby').lobby.tictactoe === 'big', 'the host picks the mode and the guest sees it');
b.send({ t: 'ready', ready: true }); await wait(200);
a.send({ t: 'start' }); await wait(300);
const ids = a.last('xstate').seats.map((s) => s.id);
const players = new Map([[a.last('welcome').id, a], [b.last('welcome').id, b]]);
const game = () => a.last('xstate').g;
const mover = () => players.get(ids[game().turn]);
ok(game().cells.length === 25, 'the board is 5x5');

players.get(ids[1]).send({ t: 'xmove', cell: 0 }); await wait(200);
ok(players.get(ids[1]).last('error')?.code === 'not_your_turn', 'the other player cannot move out of turn');
mover().send({ t: 'xmove', cell: 0 }); await wait(200);
mover().send({ t: 'xmove', cell: 0 }); await wait(200);
ok(mover().last('error')?.code === 'bad_request', 'a taken cell is refused');
for (const cell of [5, 1, 6, 2, 7, 3]) { mover().send({ t: 'xmove', cell }); await wait(150); }
ok(game().winner === 0 && JSON.stringify(game()) === JSON.stringify(b.last('xstate').g), 'four in a row wins and both players agree');
a.send({ t: 'rematch' }); await wait(200); b.send({ t: 'rematch' }); await wait(300);
ok(game().winner === null && game().last === null && game().mode === 'big' && a.last('xstate').seats[0].id === ids[1], 'a new game starts in the same mode with sides swapped');
a.send({ t: 'resign' }); await wait(300);
ok(game().resigned === true, 'when one player resigns the other wins');
process.exit(process.exitCode ?? 0);
