// Not yet tried on a device with this version. Runs inside the app via nodejs-mobile (capacitor-nodejs).
// stage.mjs puts host.cjs and the exported web app (web/) next to this file.
const path = require('path');

// Tell the launcher how the server is doing, so a failure shows on the phone's screen instead of only in logcat.
// Repeated every second because the page may start listening after the first message.
let status = `starting (Node ${process.version})`;
let channel = null;
try { channel = require('bridge').channel; } catch { /* plain Node, outside the app */ }
if (channel) setInterval(() => channel.send('host-status', status), 1000);

const fail = (e) => {
  status = `failed: ${(e && (e.stack || e.message)) || e}`;
  console.error(status);
};
process.on('uncaughtException', fail); // keeps Node alive long enough to report it

try {
  const { startHost } = require('./host.cjs');
  startHost({ port: 8787, host: '0.0.0.0', staticDir: path.join(__dirname, 'web') })
    .then((h) => {
      status = `listening on port ${h.port}`;
      console.log("DiceN'Cards rooms " + status);
    })
    .catch(fail);
} catch (e) {
  fail(e);
}
