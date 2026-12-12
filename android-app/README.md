# Lagos Tycoon for Android: host from a phone

**Status: NOT BUILT, NOT TESTED.** Written without an Android SDK or device. What was checked: `npm run stage` builds, and the staged server plus launcher page work under plain Node in a browser (launcher waits, passes the phone address, Host screen shows the right QR). Everything native (Kotlin, manifest, nodejs-mobile) has never been compiled.

## How it works
1. The app opens `www/index.html` (the launcher) inside Capacitor.
2. The `capacitor-nodejs` plugin starts `nodejs/main.js`, which runs the same rooms server as `npm run host` (`host.cjs`) on port 8787 and serves the exported web app from the same port.
3. The launcher polls `http://localhost:8787/rooms`, asks the `LagosHost` plugin for the phone's Wi-Fi or hotspot address, then opens `http://localhost:8787/?host=<address>`.
4. The web app (`apps/web/lib/native.ts`) uses that address in the QR code and invite links. Friends open `http://<address>:8787` in any browser.
5. `HostService` is a foreground service (notification, wake lock, Wi-Fi lock) so Android keeps the room alive.

## Build
```
cd android-app
npm install
npm run add      # npx cap add android, then copies our Kotlin files and manifest changes in
npm run sync     # after any web or server change: build, stage, cap sync, re-apply native files
npm run open     # Android Studio
```
`npm run stage` alone builds the web export and the host and fills `www/`.

## Things to check first (my best guesses)
- The `capacitor-nodejs` config keys (`nodeDir`, `startMode`) and package version: read its README. Node there is about v18, so check `host.cjs` starts (it only uses `ws` and `node:` built-ins).
- Capacitor major version vs `registerPlugin` in `MainActivity.java` (written for 6 and 7).
- The notification permission prompt (Android 13+) and the camera permission (QR scan) are written but unrun. If the user declines notifications the service still runs, only hidden. The camera prompt relies on Capacitor's WebView handling `getUserMedia`; check the Join screen scanner.
- Ending the game: the notification has an "End game" button and swiping the app away ends the room (the service kills the process, which also stops the Node server). Check both really stop the server.
- `FOREGROUND_SERVICE_SPECIAL_USE` may need a Play Console declaration.
- `window.Capacitor` on `http://localhost:8787` (allowNavigation) may not exist. That is why the launcher hands the address over in `?host=`; the plugin is only needed on the launcher page.
- Hotspot interface names differ by maker (`lanAddress()`); log what it returns.

## Two-phone test
1. Phone A: turn the hotspot on, open the app, wait for "Host on Wi-Fi or hotspot", create a room.
2. Phone B: join A's hotspot (no mobile data needed), scan the QR, join, play a few turns.
3. Lock A's screen for 2 minutes, then check B can still play (foreground service).
4. Switch B to another app and back, check it rejoins.
5. Close the app on A: the room ends (rooms live in memory).
