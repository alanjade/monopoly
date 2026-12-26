# DiceN'Cards for Android: host from a phone

**Status: not yet tried on a device, and the APK has not been compiled yet.** Checked: the Android project generates and syncs with Capacitor 8, and the staged server passes the room tests on Node 18 (the version on the phone). The Kotlin and Gradle changes are first compiled by the `android` workflow.

## Get the APK without Android Studio
Every build from `main` is also published to the `android-latest` release as `dicencards.apk`; the website's "Get the Android app" link points there (set `NEXT_PUBLIC_APK_URL` to host the file somewhere else). The link is hidden inside the app, in an installed web app and on iPhones.

Push, open the repository's Actions tab, pick the `android` workflow, and download `dicencards-debug` from the finished run. Install `app-debug.apk` on the phone that will host (allow installs from unknown sources). It is a debug build with Google's test ad ids: for testing, not for the Play Store.

## How it works
1. The app opens `www/index.html` (the launcher) inside Capacitor.
2. The `capacitor-nodejs` plugin starts `nodejs/main.js`, which runs the same rooms server as `npm run host` (`host.cjs`) on port 8787 and serves the exported web app from the same port.
3. The launcher polls `http://localhost:8787/rooms`, asks the `LagosHost` plugin for the phone's Wi-Fi or hotspot address, then opens `http://localhost:8787/?host=<address>`.
4. The web app (`apps/web/lib/native.ts`) uses that address in the QR code and invite links. Friends open `http://<address>:8787` in any browser.
5. `HostService` is a foreground service (notification, wake lock, Wi-Fi lock) so Android keeps the room alive.

## Build locally
Needs Node 22, JDK 21 and Android SDK 36.
```
cd android-app
npm install
npm run add      # npx cap add android, then copies our Kotlin files and manifest changes in
npm run sync     # after any web or server change: build, stage, cap sync, re-apply native files
npm run open     # Android Studio
```
`npm run stage` alone builds the web export and the host and fills `www/`.

## Things to check first (my best guesses)
- `capacitor-nodejs` is installed from its GitHub release (it is not on npm). Its author no longer recommends it for new projects and its Node is stuck on 18, which is past end of life. It only serves the local network here, but plan a replacement if the app goes on the Play Store.
- Capacitor major version vs `registerPlugin` in `MainActivity.java` (Capacitor 8 here).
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
