// Not yet tried on a device. Runs inside the app via nodejs-mobile (capacitor-nodejs).
// stage.mjs puts host.cjs and the exported web app (web/) next to this file.
const path = require('path');
const { startHost } = require('./host.cjs');

startHost({ port: 8787, host: '0.0.0.0', staticDir: path.join(__dirname, 'web') })
  .then((h) => console.log('Lagos Tycoon rooms listening on port ' + h.port))
  .catch((e) => { console.error('host failed', e); });
