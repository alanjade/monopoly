// A Whot! table game that is already under way survives the host being stopped and started again: the same hands and market
// come back, and nobody forfeits for "not showing up". This script starts the host itself, twice, with the same DATA_DIR:
//   npm run e2e:tournament-resume -w @lagos/rooms   (needs `npm run build:host -w @lagos/rooms` first)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8792, HTTP = `http://localhost:${PORT}`, WS = `ws://localhost:${PORT}/room`;
const dir = mkdtempSync(join(tmpdir(), 'lagos-host-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const ORG = 'lan:organiser-0001', BOB = 'lan:player-bob-0002', CAT = 'lan:player-cat-0003';
const name = `r-${Math.random().toString(36).slice(2, 8)}`;

const startHost = async () => {
  const child = spawn(process.execPath, [new URL('../dist/host.cjs', import.meta.url).pathname], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TOURNAMENT_ADMINS: ORG, BOT_STEP_MS: '50' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${HTTP}/rooms`)).ok) return child; } catch { /* not up yet */ } await wait(100); }
  throw new Error('host did not start');
};
const stop = (child) => new Promise((done) => { child.once('exit', done); child.kill(); });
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

let host = await startHost();
try {
  await call('create', ORG, { title: 'Resume Cup', game: 'whot' });
  for (const [t, n] of [[ORG, 'Tunde'], [BOB, 'Amaka'], [CAT, 'Bisi']]) await call('join', t, { name: n });
  await call('start', ORG);
  const room = (await call('', ORG)).body.tables[0][0].room;

  const tickets = [ORG, BOB, CAT];
  let players = await Promise.all(tickets.map((t) => open(room, t)));
  await wait(1500);
  // Whoever is on turn picks one card, so the game is no longer the opening deal.
  const mover = (ps) => { const seats = ps[0].last('wstate').seats.map((s) => s.id); return ps.find((p) => p.last('welcome').id === seats[ps[0].last('wstate').v.turn]); };
  const m1 = mover(players); m1.send({ t: 'wdraw' }); await wait(500);
  const before = players.map((p) => p.last('wstate').v);
  ok(before[0].marketN < 54 - 3 * 6 - 1 && before.every((v) => v.counts.join() === before[0].counts.join()), 'a card has been picked: the game is under way');
  ok((await call('', ORG)).body.tables[0][0].due === null, 'the table has begun, so no one can forfeit for not coming');
  players.forEach((p) => p.ws.close()); await wait(300);

  await stop(host);
  host = await startHost();

  players = await Promise.all(tickets.map((t) => open(room, t)));
  await wait(1500);
  ok(players.every((p) => !p.last('error') && p.last('wstate')), 'all three get back into the same room and see the game');
  const after = players.map((p) => p.last('wstate').v);
  ok(after[0].counts.join() === before[0].counts.join() && after[0].marketN === before[0].marketN && after[0].top.id === before[0].top.id, 'the game carries on from where it was: same card counts, market and top card');
  ok(after.every((v, i) => v.hand.map((c) => c.id).join() === before[i].hand.map((c) => c.id).join()), 'each player holds the same cards');
  ok((await call('', ORG)).body.tables[0][0].ranking === null && (await call('', ORG)).body.champion === null, 'nobody was dropped by the restart');
  // And it can still be finished: two resign, the third wins and the table is ranked.
  const [a, b] = players.filter((p) => p !== mover(players));
  a.send({ t: 'resign' }); await wait(300); b.send({ t: 'resign' }); await wait(1500);
  ok((await call('', ORG)).body.tables[0][0].ranking?.length === 3, 'the game finishes and the table is ranked');
} finally {
  await stop(host);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(process.exitCode ?? 0);
