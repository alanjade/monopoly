// Daily limit check, against the real Worker and a fake Supabase.
//   npx wrangler dev --local --var SUPABASE_URL:http://localhost:8788 --var SUPABASE_ANON_KEY:anon --var SUPABASE_SERVICE_KEY:service \
//        --var FREE_ONLINE_GAMES:2 --var AD_REWARD:test
//   then: npm run e2e:limit -w @lagos/rooms
import http from 'node:http';
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787';
const HTTP = BASE.replace(/^ws/, 'http');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const rand = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

// ---- a fake Supabase: /auth/v1/user and the three rpc functions
const ids = { 'tok-alice': '11111111-1111-4111-8111-111111111111', 'tok-bob': '22222222-2222-4222-8222-222222222222' };
const day = new Map(); const log = [];
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.url === '/auth/v1/user') { const id = ids[(req.headers.authorization ?? '').replace('Bearer ', '')]; return id ? send(200, { id }) : send(401, {}); }
    const m = req.url.match(/^\/rest\/v1\/rpc\/(\w+)$/);
    if (!m || req.headers.authorization !== 'Bearer service') return send(401, {});
    const { p_user, p_day } = JSON.parse(body || '{}'); const k = `${p_user}:${p_day}`; const row = day.get(k) ?? { finished: 0, bonus: 0 };
    log.push(m[1]);
    if (m[1] === 'games_status') return send(200, [row]);
    if (m[1] === 'bump_finished') { row.finished++; day.set(k, row); return send(200, row.finished); }
    if (m[1] === 'grant_bonus') { row.bonus++; day.set(k, row); return send(200, row.bonus); }
    send(404, {});
  });
});
await new Promise((r) => server.listen(8788, r));

const open = (code, hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/room/${code}`); const got = [];
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ ws, got, say: (m) => ws.send(JSON.stringify(m)), last: (t) => [...got].reverse().find((m) => m.t === t) }); };
});
/** One whole online game between two people: made, joined, started, and ended by the guest resigning. */
async function playGame(hostAuth, guestAuth) {
  const code = rand();
  const host = await open(code, { t: 'hello', name: 'Host', create: true, auth: hostAuth });
  if (host.last('error') || (await wait(250), host.last('error'))) return { blocked: host.last('error') };
  const guest = await open(code, { t: 'hello', name: 'Guest', auth: guestAuth });
  await wait(250);
  if (guest.last('error')) return { blocked: guest.last('error'), host };
  guest.say({ t: 'ready', ready: true }); await wait(150);
  host.say({ t: 'start' }); await wait(300);
  guest.say({ t: 'resign' }); await wait(600); // two players: the other wins, the game is over
  const over = host.last('state')?.state.phase === 'over';
  host.ws.close(); guest.ws.close();
  return { over };
}
const limit = async (tok) => (await fetch(`${HTTP}/limit`, { headers: tok ? { authorization: `Bearer ${tok}` } : {} })).json();

let g = await playGame('tok-alice', 'tok-bob');
ok(g.over, 'game 1 finishes');
let l = await limit('tok-alice'); ok(l.used === 1 && l.allowed === 2 && l.signedIn, `after game 1: ${l.used} of ${l.allowed} used`);
g = await playGame('tok-alice', 'tok-bob'); ok(g.over, 'game 2 finishes');
l = await limit('tok-alice'); ok(l.used === 2, `after game 2: ${l.used} of ${l.allowed} used`);
ok(log.filter((x) => x === 'bump_finished').length === 4, 'each of the 4 seats was counted exactly once');

g = await playGame('tok-alice', undefined);
ok(g.blocked?.code === 'limit', `alice is turned away at the limit (${g.blocked?.code})`);
ok(g.blocked?.limit?.used === 2 && g.blocked?.limit?.allowed === 2 && g.blocked.limit.resetAt > Date.now(), 'with the numbers and a reset time');

let r = await fetch(`${HTTP}/bonus`, { method: 'POST', headers: { authorization: 'Bearer tok-alice' } });
ok(r.status === 200, 'the stand-in ad grants a bonus game');
l = await limit('tok-alice'); ok(l.allowed === 3, `allowance is now ${l.allowed}`);
r = await fetch(`${HTTP}/bonus`, { method: 'POST' }); ok(r.status === 401, 'no bonus without signing in');
g = await playGame('tok-alice', undefined); ok(g.over, 'alice can play the bonus game');
g = await playGame('tok-alice', undefined); ok(g.blocked?.code === 'limit', 'and is stopped again afterwards');

g = await playGame(undefined, undefined); ok(g.over, 'guests are never blocked by the server');
g = await playGame('forged-token', undefined); ok(g.over, 'a forged token is treated as a guest');
l = await limit('tok-bob'); ok(l.used === 2, 'bob (guest seat both times) was counted for the 2 games he finished');
ok((await limit()).signedIn === false, '/limit without a token says signed out');
server.close(); process.exit(process.exitCode ?? 0);
