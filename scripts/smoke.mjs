#!/usr/bin/env node
// Checks a deployed rooms server: the room list answers and a room can be created over a WebSocket.
//   node scripts/smoke.mjs wss://lagos-tycoon-rooms-staging.<you>.workers.dev
//   node scripts/smoke.mjs ws://localhost:8787
// When the server requires sign-in (REQUIRE_SIGN_IN) it answers an anonymous player with a sign_in error. That still proves the room server is up and
// speaking the protocol, so the smoke test counts it as a pass and says so; it cannot create a room without an account.
// Optional: ORIGIN=https://your-site.vercel.app sends that Origin (needed when ALLOWED_ORIGINS is set; Node's WebSocket cannot set it, so the room check is skipped with a note).
const base = (process.argv[2] ?? process.env.ROOMS_URL ?? '').replace(/\/$/, '');
if (!/^wss?:\/\//.test(base)) { console.error('Usage: node scripts/smoke.mjs wss://<rooms-host>'); process.exit(2); }
const http = base.replace(/^ws/, 'http');
const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
let failed = false;
const ok = (cond, msg) => { console.log(cond ? 'PASS' : 'FAIL', msg); if (!cond) failed = true; };

try {
  // A fresh deploy can take a few seconds to reach every Cloudflare location, so an early 404 is retried before it counts as a failure.
  let res, body;
  for (let attempt = 1; attempt <= 5; attempt++) {
    res = await fetch(`${http}/rooms`, { headers: process.env.ORIGIN ? { Origin: process.env.ORIGIN } : {} });
    body = await res.json().catch(() => null);
    if (res.ok && Array.isArray(body?.rooms)) break;
    if (attempt < 5) await new Promise((r) => setTimeout(r, 3000));
  }
  ok(res.ok && Array.isArray(body?.rooms), `GET /rooms answers with a list (${res.status})`);
} catch (e) { ok(false, `GET /rooms reachable (${e.message})`); }

const seen = await new Promise((resolve) => {
  const got = new Set();
  const errors = [];
  let ws;
  let finished = false;
  const done = (why) => { if (finished) return; finished = true; try { ws?.close(); } catch { /* closed */ } resolve({ got, errors, why }); };
  const timer = setTimeout(() => done('timeout'), 10000);
  try { ws = new WebSocket(`${base}/room/${code}`); } catch (e) { clearTimeout(timer); return resolve({ got, errors, why: e.message }); }
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name: 'Smoke', create: true }));
  ws.onmessage = (ev) => {
    let m = null;
    try { m = JSON.parse(String(ev.data)); got.add(m.t); } catch { /* ignore */ }
    if (m?.t === 'error') { errors.push(m.code ?? 'error'); clearTimeout(timer); done('error message'); return; }
    if (got.has('welcome') && got.has('lobby')) { clearTimeout(timer); done('ok'); }
  };
  ws.onerror = () => { clearTimeout(timer); done('error'); };
  ws.onclose = () => { clearTimeout(timer); done('closed'); };
});
if (seen.errors.includes('sign_in') && !seen.got.has('welcome')) {
  ok(true, 'room server answered over the WebSocket: it requires sign-in, so a room cannot be made without an account');
} else {
  ok(seen.got.has('welcome'), `room ${code} welcomed the first player`);
  ok(seen.got.has('lobby'), 'room sent the lobby');
  if (seen.errors.length) console.log(`(the room answered with an error: ${seen.errors.join(', ')})`);
}
if (failed) console.log(`(ended with: ${seen.why}; messages seen: ${[...seen.got].join(', ') || 'none'})`);
process.exit(failed ? 1 : 0);
