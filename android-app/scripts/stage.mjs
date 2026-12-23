// Builds the web app (static export) and the Node host, and lays them out for Capacitor:
//   www/index.html            launcher page (what the WebView opens first)
//   www/nodejs/package.json   names main.js as the entry point
//   www/nodejs/main.js        starts the host
//   www/nodejs/host.cjs       the rooms server
//   www/nodejs/web/           the exported web app the server hands to every phone
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..');
const repo = join(app, '..');
const run = (cmd, env = {}) => execSync(cmd, { cwd: repo, stdio: 'inherit', env: { ...process.env, ...env } });

// NEXT_PUBLIC_ROOMS_URL must be unset: the page then uses the hostname it was opened from, on port 8787.
const env = { EXPORT: '1' };
delete process.env.NEXT_PUBLIC_ROOMS_URL;
run('npm run build:web', env);
run('npm run build:host -w @lagos/rooms');

const www = join(app, 'www');
rmSync(www, { recursive: true, force: true });
mkdirSync(join(www, 'nodejs'), { recursive: true });
cpSync(join(app, 'launcher', 'index.html'), join(www, 'index.html'));
cpSync(join(app, 'nodejs', 'main.js'), join(www, 'nodejs', 'main.js'));
// Without this the plugin looks for index.js and never starts the server.
cpSync(join(app, 'nodejs', 'package.json'), join(www, 'nodejs', 'package.json'));
const host = join(repo, 'apps/rooms/dist/host.cjs');
if (!existsSync(host)) throw new Error('host.cjs was not built');
cpSync(host, join(www, 'nodejs', 'host.cjs'));
cpSync(join(repo, 'apps/web/out'), join(www, 'nodejs', 'web'), { recursive: true });
console.log('staged into', www);
