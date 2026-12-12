// Bot pacing check: a bot plays ONE move per alarm, so clients see each move instead of a burst.
//   npx wrangler dev --local     then: npm run e2e:bots -w @lagos/rooms
const BASE = process.env.ROOMS_URL ?? 'ws://localhost:8787/room';
const rand = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (code, hello) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/${code}`); const log = [];
  ws.onmessage = (e) => log.push({ ...JSON.parse(e.data), at: Date.now() });
  ws.onopen = () => { ws.send(JSON.stringify(hello)); resolve({ ws, log }); };
});
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const states = (p) => p.log.filter((m) => m.t === 'state');

const code = rand();
const host = await open(code, { t: 'hello', name: 'Host', create: true });
const guest = await open(code, { t: 'hello', name: 'Guest' });
await wait(300);
guest.ws.send(JSON.stringify({ t: 'ready', ready: true }));
await wait(200);
host.ws.send(JSON.stringify({ t: 'start', options: {} }));
await wait(500);
const guestId = host.log.find((m) => m.t === 'welcome') && states(host)[0].seats.find((s) => s.name === 'Guest').id;
// The guest drops; the host hands their seat to a bot.
guest.ws.close();
await wait(500);
host.ws.send(JSON.stringify({ t: 'bot', id: guestId }));
await wait(300);
// The host plays until the turn passes to the bot seat, then we watch the bot.
const me = () => states(host).at(-1);
for (let i = 0; i < 40 && me().state.turn === 0; i++) {
  const s = me().state;
  const type = { roll: 'ROLL', buy: 'DECLINE', end: 'END_TURN', tax: 'PAY_TAX', goslow: 'WAIT_IT_OUT', auction: 'PASS_BID', debt: 'DECLARE_BANKRUPT' }[s.phase] ?? 'END_TURN';
  const action = type === 'PAY_TAX' ? { type, choice: 'percent' } : { type };
  host.ws.send(JSON.stringify({ t: 'act', action })); await wait(200);
}
const mark = states(host).length;
// Watch until the turn comes back to the host (or 8 s). A bot turn can be as short as roll then end turn, so it
// is two updates at least; asking for three failed whenever the bot happened to roll and have nothing to do.
for (let i = 0; i < 80 && me().state.turn !== 0; i++) await wait(100);
await wait(300);
const fresh = states(host).slice(mark);
ok(fresh.length >= 2, `the bot's turn arrived as separate updates (${fresh.length})`);
const gaps = fresh.slice(1).map((m, i) => m.at - fresh[i].at);
ok(gaps.every((g) => g >= 500), `updates are spaced out (gaps ms: ${gaps.join(', ')})`);
const logGrowth = fresh.slice(1).map((m, i) => m.state.log.length - fresh[i].state.log.length);
ok(logGrowth.every((n) => n <= 3), `each update holds about one move (new log lines: ${logGrowth.join(', ')})`);
process.exit(process.exitCode ?? 0);
