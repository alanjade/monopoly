# Hosting a game from a phone (no laptop)

Status: the room logic is ready to run on a phone. The Android wrapper is in `android-app/` (see its README); the `android` workflow builds it, and it has not been tried on a device.

## What exists

- `RoomCore` (`packages/engine/src/room.ts`) is the whole room: lobby, game, chat, clocks, bots, seat holds, the public list. It does not use Cloudflare. It talks to the world through `RoomIO`: a storage object (with one alarm), the list of open sockets, and the public room list.
- The Cloudflare Durable Object (`apps/rooms/src/index.ts`) is a thin wrapper around it.
- `apps/rooms/node-host/host.ts` is a second wrapper for plain Node: memory storage, timers for alarms, the `ws` package for sockets, `GET /rooms`, and the `ALLOWED_ORIGINS` rule. `npm run host -w @lagos/rooms` builds it to `apps/rooms/dist/host.cjs` and runs it. Every `e2e:*` script passes against both wrappers, except `e2e:tournament`, which runs on the Node host only (the Worker needs Supabase accounts for tournaments).
- Tournaments work on the Node host too: `TournamentCore` (packages/engine/src/tournament-core.ts) is the same code the Worker's tournament object runs. Phones have no accounts here, so each one sends a random ticket (`lan:…`) instead of a sign-in token. The organiser is whoever uses the computer running the host, or the tickets named in `TOURNAMENT_ADMINS`. Tournaments live in memory and end when the host stops.

So a third wrapper is all a phone needs.

## What the Android app still needs

The list below is the original plan. The first route (nodejs-mobile) is the one in `android-app/`; none of it has been tried on a device.

1. **A socket server on the phone.** The WebView cannot listen for connections. Two ways:
   - Run `dist/host.cjs` inside the app with [nodejs-mobile](https://github.com/nodejs-mobile/nodejs-mobile) (a Capacitor plugin exists). Least new code: the Node host runs as it is. Adds roughly 20 to 30 MB to the app.
   - Write a small native Capacitor plugin (Kotlin, with a library such as Java-WebSocket) that accepts sockets and passes each message to `RoomCore` running in the WebView, and sends its replies back. Smaller app, more native code, and a bridge to test.
2. **The web app served from the phone.** Done on the web side: the room page now reads its code from the address (`/room?code=ABC234`), so `EXPORT=1 npm run build:web` writes the whole app as plain files into `apps/web/out`. The Node host serves them when `STATIC_DIR` is set, so the app and the rooms share one port (the app's room address defaults to the same hostname on port 8787). Old `/room/ABC234` links still redirect on the normal Vercel build. What remains is running that server on the phone.
3. **The phone's own address.** A host phone needs its Wi-Fi or hotspot IP for the QR code. The web app cannot read it, so the plugin has to report it (`lib/lan.ts` already knows what a private address looks like). Android hotspots are usually `192.168.43.1`.
4. **Staying alive.** Android stops background apps. The app needs a foreground service with a notification while it hosts, or the room dies when the host's screen turns off. Rooms live in memory, so closing the app ends the game; the seat-hold and rejoin logic only covers guests.
5. **Play-test** on real phones, on a hotspot with no internet, with a guest joining by QR code.

## Things to know

- Plain `ws://` and `http://` to a private address work from an `https` page only if the page itself is served over `http`, so guests must use the `http://` address, not a Vercel one. The Join screen should say so.
- `scripts/host.mjs` (`npm run host`) still runs `wrangler dev` for laptop hosting. It could use the Node host instead, which removes the Cloudflare dependency and the workerd download; not changed yet because it has been tested as it is.
- Tournaments are saved in `DATA_DIR` (`npm run host` uses `.host-data/` in the project folder), so stopping and starting the host does not end them. A game under way carries on from where it was once its players come back to the room (a seat left empty for long enough is given to a bot, as with any dropped connection); players who had not arrived get a fresh 3 minutes.
