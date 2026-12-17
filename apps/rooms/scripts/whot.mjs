// Online Whot! over real sockets: three players, private hands, turns, a bad move, a whole game played to the end, a rematch, then a resignation.
//   npm run host -w @lagos/rooms   (or wrangler dev)   then: npm run e2e:whot -w @lagos/rooms
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const rand = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (code, hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ ws, log, send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

// What a player may play: the same rule the room checks.
const canPlay = (v, c) => {
  if (v.winner !== null) return false;
  // Nobody may finish on a special card (1, 2, 5, 8, 14 or Whot): with only that left, you pick.
  if (v.hand.length === 1 && (c.shape === 'whot' || [1, 2, 5, 8, 14].includes(c.n))) return false;
  if (v.pick > 0) return c.shape !== 'whot' && c.n === v.pickN;
  if (c.shape === 'whot') return true;
  if (v.want) return c.shape === v.want;
  return c.shape === v.top.shape || c.n === v.top.n;
};

const code = rand();
const a = await open(code, { t: 'hello', name: 'Tunde', create: true, game: 'whot', public: true });
const b = await open(code, { t: 'hello', name: 'Amaka' });
const c = await open(code, { t: 'hello', name: 'Bisi' });
await wait(300);
ok(a.last('lobby')?.lobby.game === 'whot' && a.last('lobby').lobby.max === 4, 'the lobby says it is a Whot! room for four');
b.send({ t: 'ready', ready: true }); c.send({ t: 'ready', ready: true }); await wait(200);
a.send({ t: 'start' }); await wait(300);
const players = [a, b, c];
const seatIds = a.last('wstate').seats.map((s) => s.id);
const byId = new Map(players.map((p) => [p.last('welcome').id, p]));
const viewOf = (p) => p.last('wstate').v;
const v0 = viewOf(a);
ok(players.every((p) => viewOf(p).hand.length === 6 && viewOf(p).counts.join() === '6,6,6'), 'everyone is dealt six cards and sees the others as counts');
ok(players.every((p) => viewOf(p).hands === null && !('market' in viewOf(p))), 'nobody is sent the market or another hand');
const mine = new Set(viewOf(a).hand.map((x) => x.id));
ok(!viewOf(b).hand.some((x) => mine.has(x.id)), 'two players never hold the same card');

const turnOf = (v) => byId.get(seatIds[v.turn]);
const idle = players.find((p) => p !== turnOf(v0));
idle.send({ t: 'wdraw' }); await wait(200);
ok(idle.last('error')?.code === 'not_your_turn', 'a player cannot pick out of turn');
const mover = turnOf(v0);
const bad = viewOf(mover).hand.find((x) => !canPlay(v0, x));
if (bad) { mover.send({ t: 'wplay', card: bad.id }); await wait(200); ok(mover.last('error')?.code === 'bad_request', 'a card the rules do not allow is refused'); }
mover.send({ t: 'wplay', card: 9999 }); await wait(200);
ok(mover.last('error')?.code === 'bad_request', 'a card that is not in your hand is refused');

// Play on: whoever is to move plays the first card that fits, or picks, until someone wins or the market closes.
let moves = 0;
for (let i = 0; i < 400; i++) {
  const v = viewOf(a);
  if (v.winner !== null) break;
  const p = turnOf(v), mv = viewOf(p);
  const card = mv.hand.find((x) => canPlay(mv, x));
  if (card) { const rest = mv.hand.filter((x) => x.id !== card.id); p.send({ t: 'wplay', card: card.id, want: (rest.find((x) => x.shape !== 'whot') ?? { shape: 'circle' }).shape }); }
  else p.send({ t: 'wdraw' });
  moves++; await wait(40);
}
let done = viewOf(a);
ok(done.winner !== null && done.hands?.length === 3, `a game was played to the end in ${moves} moves, and every hand is shown`);
ok(players.every((p) => viewOf(p).winner === done.winner), 'every player agrees who won');

players.forEach((p) => p.send({ t: 'rematch' })); await wait(400);
ok(viewOf(a).winner === null && viewOf(a).counts.join() === '6,6,6', 'when everyone asks, a new game begins with six cards each');
const second = a.last('wstate').seats.map((s) => s.id);
const g2 = viewOf(a);
const firstPlayer = byId.get(second[g2.turn]);
ok(firstPlayer !== undefined, 'the new game has a player on turn');

const leaver = players[2];
leaver.send({ t: 'resign' }); await wait(300);
ok(viewOf(a).out.filter(Boolean).length === 1 && viewOf(a).winner === null, 'a player who resigns is out and the game goes on');
players[1].send({ t: 'resign' }); await wait(300);
ok(viewOf(a).winner !== null && viewOf(a).hands?.length === 3, 'when only one player is left they win');
process.exit(process.exitCode ?? 0);
