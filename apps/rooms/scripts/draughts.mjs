// Online Draughts over real sockets: two players, turns, a bad move, a chain of jumps played step by step, then a resignation.
//   npm run host -w @lagos/rooms   (or wrangler dev)   then: npm run e2e:draughts -w @lagos/rooms
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const rand = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (code, hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ ws, log, send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

// Dark squares have (row + column) odd; a step is a slide to an empty diagonal square, or a jump over an enemy piece.
const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
function steps(g) {
  const forward = g.turn === 0 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
  const out = [];
  const from = g.chain !== null ? [g.chain] : g.board.flatMap((p, i) => (p && p.side === g.turn ? [i] : []));
  for (const i of from) {
    const p = g.board[i]; const r = Math.floor(i / 8), c = i % 8;
    for (const [dr, dc] of p.king ? DIRS : forward) {
      const r1 = r + dr, c1 = c + dc, r2 = r + 2 * dr, c2 = c + 2 * dc;
      if (r1 < 0 || r1 > 7 || c1 < 0 || c1 > 7) continue;
      const near = g.board[r1 * 8 + c1];
      if (near && near.side !== p.side && r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8 && !g.board[r2 * 8 + c2]) out.push({ from: i, to: r2 * 8 + c2, jump: true });
      else if (!near && g.chain === null) out.push({ from: i, to: r1 * 8 + c1, jump: false });
    }
  }
  return out.some((s) => s.jump) ? out.filter((s) => s.jump) : out;
}

const code = rand();
const a = await open(code, { t: 'hello', name: 'Tunde', create: true, game: 'draughts', public: true });
const b = await open(code, { t: 'hello', name: 'Amaka' });
await wait(300);
ok(a.last('lobby')?.lobby.game === 'draughts' && a.last('lobby').lobby.max === 2, 'the lobby says it is a Draughts room for two');
const c = await open(code, { t: 'hello', name: 'Late' }); await wait(200);
ok(c.last('error')?.code === 'full', 'a third player is turned away');
b.send({ t: 'ready', ready: true }); await wait(200);
a.send({ t: 'start' }); await wait(300);
let g = a.last('dstate')?.g;
const ids = a.last('dstate').seats.map((s) => s.id);
ok(g && g.turn === 0 && g.board.filter((p) => p?.side === 0).length === 12 && ids.length === 2, 'the game starts with 12 pieces a side and Green to move');
const players = new Map([[a.last('welcome').id, a], [b.last('welcome').id, b]]);
const mover = (g) => players.get(ids[g.turn]);
const waiter = (g) => players.get(ids[1 - g.turn]);

const first = steps(g)[0];
waiter(g).send({ t: 'dmove', from: first.from, to: first.to }); await wait(200);
ok(waiter(g).last('error')?.code === 'not_your_turn', 'the other player cannot move out of turn');
mover(g).send({ t: 'dmove', from: first.from, to: first.from }); await wait(200);
ok(mover(g).last('error')?.code === 'bad_request', 'a move the rules do not allow is refused');
mover(g).send({ t: 'dmove', from: first.from, to: first.to }); await wait(200);
const after = b.last('dstate').g;
ok(after.turns === 1 && after.turn === 1 && after.board[first.to] !== null, 'a legal step is played and both players see it');

// Play on: whoever is to move takes the first legal step (a jump if there is one), through jumps and chains, until it ends or 120 steps.
let played = 1, jumps = 0;
for (let i = 0; i < 120; i++) {
  g = a.last('dstate').g;
  if (g.winner !== null || g.draw) break;
  const s = steps(g); if (s.length === 0) break;
  const pick = s[i % s.length];
  mover(g).send({ t: 'dmove', from: pick.from, to: pick.to }); played++; if (pick.jump) jumps++;
  await wait(70);
}
g = a.last('dstate').g;
ok(played > 10 && JSON.stringify(a.last('dstate').g) === JSON.stringify(b.last('dstate').g), `${played} steps (${jumps} jumps) were played and both players still agree`);
if (g.winner === null && !g.draw) { waiter(g).send({ t: 'resign' }); await wait(300); ok(a.last('dstate').g.winner === g.turn && a.last('dstate').g.end === 'resigned', 'when one player resigns the other wins'); }
else ok(true, `the game ended on its own (${g.end})`);
process.exit(process.exitCode ?? 0);
