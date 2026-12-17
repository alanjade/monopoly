// A laptop-hosted tournament survives the host being stopped and started again. This script starts the host itself, twice,
// with the same DATA_DIR:   npm run e2e:tournament-restart -w @lagos/rooms   (needs `npm run build:host -w @lagos/rooms` first)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8791, HTTP = `http://localhost:${PORT}`, WS = `ws://localhost:${PORT}/room`;
const dir = mkdtempSync(join(tmpdir(), 'lagos-host-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const ORG = 'lan:organiser-0001', BOB = 'lan:player-bob-0002', CAT = 'lan:player-cat-0003', DEE = 'lan:player-dee-0004';
const name = `t-${Math.random().toString(36).slice(2, 8)}`;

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
const open = (code, hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${WS}/${code}`); const log = [];
  ws.onmessage = (e) => log.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ ws, log, send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...log].reverse().find((m) => m.t === t) }); };
});

let host = await startHost();
try {
  await call('create', ORG, { title: 'Survivor Cup', game: 'draughts' });
  for (const [t, n] of [[ORG, 'Tunde'], [BOB, 'Amaka'], [CAT, 'Bisi'], [DEE, 'Chi']]) await call('join', t, { name: n });
  const started = await call('start', ORG);
  ok(started.status === 200 && started.body.rounds?.length === 2, 'four players, started');
  const before = await call('', ORG);
  const room = before.body.rounds[0].find((m) => m.room)?.room;
  ok(!!room, 'the organiser has a match room');

  await stop(host);
  host = await startHost();

  const list = await (await fetch(`${HTTP}/tournaments`)).json();
  ok(list.tournaments.some((t) => t.name === name && t.state === 'playing' && t.players === 4), 'after a restart the tournament is back in the public list');
  const after = await call('', ORG);
  ok(after.status === 200 && after.body.title === 'Survivor Cup' && after.body.players.length === 4, 'its title and players are still there');
  ok(after.body.rounds[0].find((m) => m.room)?.room === room, 'and the match keeps the same room code');
  ok((await call('join', 'lan:late-0005', { name: 'Late' })).body.error === 'closed', 'registration is still closed');

  // The match room works again: its two players can connect and are told who they are.
  const a = await open(room, { t: 'hello', name: 'whatever', game: 'draughts', auth: ORG });
  await wait(300);
  ok(!a.last('error') && !!a.last('welcome'), 'the match room accepts its player again');
  a.ws.close();
} finally {
  await stop(host);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(process.exitCode ?? 0);
