#!/usr/bin/env node
// Host Lagos Tycoon on this machine so phones on the same Wi-Fi or hotspot can play with no internet.
//   npm run host            (builds the web app the first time)
//   npm run host -- --rebuild
// One Node server (apps/rooms/node-host) carries the rooms and the exported web app on port 8787, on every interface.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 8787); // the web app looks for the rooms on port 8787 of the address it was opened from
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

/** Private IPv4 addresses of this machine (what phones on the same network should type). */
export function lanAddresses(ifaces = networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(a.address)) out.push({ name, address: a.address });
    }
  }
  return out;
}

async function waitFor(url, ms = 90000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.status < 500) return true; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(root, 'apps/web/out');
  const needBuild = process.argv.includes('--rebuild') || !existsSync(join(out, 'index.html'));
  if (needBuild) {
    console.log('Building the web app (first run only, takes a minute)…');
    const b = spawnSync(npm, ['run', 'build:web'], { cwd: root, stdio: 'inherit', env: { ...process.env, EXPORT: '1', NEXT_PUBLIC_ROOMS_URL: '' } });
    if (b.status !== 0) { console.error('Build failed.'); process.exit(b.status ?? 1); }
  }
  const h = spawnSync(npm, ['run', 'build:host', '-w', '@lagos/rooms', '--silent'], { cwd: root, stdio: 'inherit' });
  if (h.status !== 0) { console.error('Could not build the rooms server.'); process.exit(h.status ?? 1); }

  const child = spawn(process.execPath, [join(root, 'apps/rooms/dist/host.cjs')], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: String(PORT), HOST: '0.0.0.0', STATIC_DIR: out, DATA_DIR: process.env.DATA_DIR ?? join(root, '.host-data') } });
  const stop = () => { child.kill(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  child.on('exit', (code) => { if (code) { console.error(`The server stopped (exit ${code}).`); process.exit(code); } });

  if (!(await waitFor(`http://127.0.0.1:${PORT}/rooms`, 30000))) { console.error('Could not start the server.'); stop(); }

  const addrs = lanAddresses();
  console.log('\nLagos Tycoon is running. No internet needed.\n');
  if (!addrs.length) console.log('No Wi-Fi or hotspot address found. Connect this machine to a network first, then run this again.\n');
  for (const a of addrs) console.log(`  Open on every phone:  http://${a.address}:${PORT}   (${a.name})`);
  console.log(`\nOn this machine you can also use http://localhost:${PORT}`);
  console.log('Then: Host on Wi-Fi or hotspot, Create a room, and share the QR code or room code.');
  console.log(`If phones cannot connect, allow port ${PORT} through this machine's firewall.\n`);
  console.log('Press Ctrl+C to stop.');
}
