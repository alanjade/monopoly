# Lagos Tycoon

Monopoly-style, Lagos-themed board game. See `docs/deployment-plan.md` for architecture, costs and phases.

## Layout

- `packages/engine`: pure TypeScript game rules (deterministic reducer). Runs on the server, offline in the app, and for bots.
- `apps/rooms`: Cloudflare Worker + Durable Object (one per room, WebSocket hibernation).
- `apps/web`: Next.js app. `/` picks a game, `/tycoon` is Lagos Tycoon, `/ludo` is Ludo (its own colours, scoped by `.ludo-theme`) `/draughts` is Draughts (scoped by `.draughts-theme`) and `/whot` is Whot! (scoped by `.whot-theme`). Pass and play with bots works offline in the browser (state saved in `localStorage`). Screens built so far: Splash, Home, Resume, Setup (with Bot difficulty), Board, Roll, Pause, Game log, Card deck, Free Parking, Rules, Settings, Language, Accessibility, Tutorial, plus the decision screens below. Online play: Online, Join (QR scan or code) and the room Lobby. Host on Wi-Fi or hotspot works from a laptop or PC (`npm run host`, below); hosting from a phone uses the Android app in `android-app/` (not yet tried on a device).

## Run

    npm install
    npm test            # engine tests
    npm run typecheck
    npm run dev:rooms   # wrangler dev
    npm run dev:web     # Next.js on http://localhost:3000
    npm run build:web
    npm run host        # host on this machine for phones on the same Wi-Fi or hotspot, no internet

## Engine status

Done: roll and move (rent by house level follows the design deed), GO salary, buy, auctions, mortgages, houses and hotels (even building), rent with houses, stations, utilities, tax (Income tax is a choice of 10% of cash or ₦200), the go-slow card (pay ₦50 or miss a move), jail (pay, roll doubles, Get out of jail free), three doubles, debt phase and bankruptcy, Owambe and Go-Slow decks (shuffled per game, reshuffle when empty), trades (cash, properties and Get out of jail free cards; the invited player accepts, rejects or counters, the proposer can cancel; a counter swaps the seats and can go back and forth up to `MAX_COUNTERS` (4) times, with the earlier offers kept in `trade.history`), optional Free Parking jackpot (`createGame(names, seed, { jackpot: true, auctionOnDecline: false, buildEvenly: false })`; the last two default to on), winner.

Bots: `botAction(state, seat, level)` and `playBots(state, { seat: level })` with the three levels from the Bot difficulty screen (`cautious`, `balanced`, `aggressive`). They buy, bid, build, mortgage, use jail cards, answer trades, and offer cash for set-completing squares once per round (a different amount each time). Bot-only games always finish in the tests.

Draughts (`packages/engine/src/draughts.ts`, exported as `draughts`): English rules on 8×8. Men move and jump forward, kings fly by default (`flying`: they move and capture along a whole diagonal and may land on any empty square past a captured piece; `newGame(false)` or the One-step kings option gives kings that move one square any way), capturing is compulsory, a piece that can jump again must (the player picks between jumps), a man that reaches the far row is crowned and its turn ends, no pieces or no moves loses, and 40 moves each with no capture or man moved is a draw. The state moves one step at a time (`play`), so a double jump shows hop by hop while `chain` is set. `botStep(g, 'easy' | 'medium' | 'hard')` is a negamax search with alpha-beta and iterative deepening under a position budget; easy also plays a random legal move 30% of the time. Pass and play or play the bot; the screen is `components/DraughtsGame.tsx`, and a game in progress is saved in `localStorage`.

Open work is tracked in `TODO.md`.

Card text lives in `packages/engine/src/cards.ts`; add or change cards there, no rule code needed for the existing effect types.
`canAct(state, seat, action)` says whether a seat may send an action right now (trades involve two seats). The room server rejects anything else.

## Web app

`apps/web` imports `@lagos/engine` directly (`transpilePackages`), so the browser runs the same reducer and bots as the server.

- `lib/geo.ts`: square index to board cell, colours, money format.
- `lib/session.ts`: the saved game (`seats` + engine `state`).
- `lib/bot-step.ts`: one bot move with the same safety fallback as `playBots`.
- `components/Game.tsx`: the Board screen. Runs bots one move every 850 ms, hands the phone between humans, saves after every move.
- `components/Board.tsx`, `Dice.tsx`, `Controls.tsx`: the board, dice and the turn buttons.
- `lib/announce.ts`: with Screen reader hints on, reads each new log line through the live region in `layout.tsx`.
- `lib/sound.ts`: `cueFor(prev, next)` picks a sound from the new log lines; `playCue` synthesises it with Web Audio when Sound is on.
- `lib/use-tablet.ts`: `useIsTablet()`, true from 900px wide. Board, My properties (split list and deed) and Trade switch to the tablet layouts; CSS lives at the end of `globals.css`.
- `components/screens/`: one full screen per decision (buy, auction, jail, tax, go-slow, raise cash, trade review), plus My properties, title deed, build and game over.

Trades: a human picks a player, ticks squares, jail cards and cash on both sides (with +50/+100/+200 cash shortcuts), and sends the offer. The builder shows the two sides weighed at face value and warns when an offer would complete a colour set for either player. Bots answer after a short pause, the proposer can cancel or edit, and a human invitee gets Accept, Reject and Counter.

Counter-offers: Counter opens the same builder on the offer's terms, written from the invitee's side (`counterDraft` in `lib/trade.ts`), and sends `COUNTER_TRADE`. The offer on the table is replaced by the new one with the seats swapped, so the first proposer now answers. The review screen shows which round it is, what moved since the last offer (`changesSince`), the face-value balance (`OfferBalance`) and the earlier offers. The 60 second clock restarts on every counter, and on round 4 the Counter button goes away. Bots haggle at most twice per negotiation, and only when the offer is at least half of what they want: they ask for the missing cash, or take back cash they were going to hand over (`counterTrade` in `packages/engine/src/bots.ts`). Amounts are not fixed: a bot's first counter asks 15 to 50% more than the bare minimum (a different amount each time), and the next one asks for exactly what is missing so two bots settle. A bot that wants a square to complete its set opens at a share of the price taken from its level's range (`setOpen`: cautious 2.5 to 3.4 times, balanced 2.9 to 3.7, aggressive 3.2 to 3.9) and will pay up to `setReach` (3.8 to 4.0 times, always above what the strictest bot asks for such a square, so any two bots can close a deal). The variation comes from the game state (`jitter`), never `Math.random`, so a phone, the room server and a replay all see the same offer. Parts: `components/TradeParts.tsx`; tests: `test/counter.test.tsx` and `packages/engine/test/engine.test.ts` (counter-offers). An offer lapses after 60 seconds and a human has 12 seconds per auction bid; both timers run in the browser. `components/TradeBuilder.tsx`, `lib/trade.ts`, `lib/countdown.ts`.

Events: when a human draws a card, pays rent or Luxury tax, passes GO, goes to jail, wins the Free Parking jackpot or goes bankrupt, a screen of its own appears (`lib/events.ts` reads the engine's state and new log lines, `components/EventCard.tsx` shows it). Bots' events stay in the message line.

`detectEvent`, the auction bid list and the engine's log lines depend on each other's wording, so change them together (tests in `test/events.test.ts` will catch a mismatch).

Preferences (`lib/settings.ts`, `lib/use-settings.ts`): saved in `localStorage`, edited on Settings, Language and Accessibility with Save/Cancel. Larger text, Reduce motion and Vibration/Haptics change the app today, and Colour-blind-safe groups draws a pattern on each colour group of the board. Sound and Screen reader hints are used; Data saver is used by online play (below). Translations (`lib/i18n/`, `lib/use-t.ts`): `en.ts` holds every string by key and is the source; `pcm`, `yo`, `ig` and `ha` translate the same keys. `useT()` gives a screen a `t('key', { vars })` for the saved language (English first, then the saved choice once read), and `makeT(lang)` builds one for a language you already know, which is how the Language screen previews your pick before Save. A key a language lacks falls back to English. `test/i18n.test.ts` fails when a language is missing a key, has an extra key or loses a `{placeholder}`. To translate another screen: add its text to `en.ts`, then to the four files, and call `t()` in the component. Language names stay in their own language.

Profile (`lib/profile.ts`, `components/screens/Profile.tsx`): name, token colour and record in `localStorage`; the name keeps the key online play always used. `Game` calls `recordGame(key, won)` when a game ends (key: the saved session's `id`, or `room:CODE` online), and the profile remembers the last 30 keys so a re-render, reload or second screen never counts a game twice. On one phone the first human seat is the profile owner; online it is your seat. Setup seeds seat 1 with the profile name and colour, and online play asks for the profile colour.

Sign in (`lib/auth.ts`, `lib/cloud.ts`, `components/screens/Signin.tsx`): an optional email one-time code through Supabase Auth, called over plain REST (no extra package). It is off, and Profile shows no sign-in, until `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set (see `apps/web/.env.example`). Setup on Supabase: run `docs/supabase.sql` (the `profiles` table, readable and writable only by its owner) and put `{{ .Token }}` in the Magic Link email template so the email carries the code. Guests lose nothing: everything works signed out, and the record stays on the phone. Sync (`syncProfile`) runs on sign-in and when the Profile screen opens, and pushes after a game ends or the name or colour changes. When both sides have a record the one with more games wins (totals are never added, so a game is never counted twice); a phone with no name yet also takes the name and colour from the cloud. Everything is best effort and never blocks play.

## Host on Wi-Fi or hotspot (no internet)

`npm run host` runs one Node server on port 8787 that carries both the rooms and the web app (exported to plain files), on every network interface, and prints the address to open on each phone, for example `http://192.168.43.1:8787`. The first run builds the web app (`--rebuild` forces it). Everyone connects to the same Wi-Fi or hotspot, one person taps Host on Wi-Fi or hotspot, Create a room, and the others scan the QR code or type the code. The game is the same as online play, so chat, bots, clocks and rejoin all work.

- The web app finds the rooms server at port 8787 of whatever address served the page (`roomsUrl()` in `lib/online.ts`), so nothing needs configuring. `NEXT_PUBLIC_ROOMS_URL` still wins in production.
- `/host` (`components/screens/Host.tsx`) reads the address with `lib/lan.ts`: on a private address it shows a QR code of it and the Create and Join buttons; on `localhost` it warns that friends cannot reach it; on a normal website it explains how to host.
- Use the printed address, not `localhost`, on the host machine too, or the QR code will not work for friends.
- If phones cannot connect, allow ports 3000 and 8787 through the host machine's firewall. Some public Wi-Fi blocks devices from talking to each other; a phone hotspot or a router you control does not.
- A phone cannot host. That needs the Android app with a local server (see `TODO.md`).

## Deploying

Staging first: `docs/deploy.md` has the Cloudflare, Vercel and Supabase steps, `.github/workflows/deploy.yml` deploys the rooms server (main goes to staging, a `v*` tag to production) and `scripts/smoke.mjs <wss-url>` checks a deployed server. Set `ALLOWED_ORIGINS` (a repo variable, `WEB_ORIGIN`) so only your site can open rooms from a browser.

## Online rooms

Players meet in a room on the Cloudflare Worker (`apps/rooms`). Protocol types are in `packages/engine/src/protocol.ts`, lobby rules in `packages/engine/src/lobby.ts`.

- `/online` creates a room (random 6 character code) or goes to `/join`; `/join` scans the host's QR code (browsers with `BarcodeDetector`, camera only starts on tap) or takes a typed code; `/room/CODE` is the lobby and then the game.
- The first player in is the host. Guests tap Ready; the host picks cash and rules and starts. 2 to 6 players. The server picks the dice seed.
- A player gets a random token on joining, saved in `localStorage`, so a dropped phone rejoins its seat. If someone drops mid-game their seat is held for 5 minutes (`SEAT_HOLD_MS`); if they are not back, a bot plays it (a Durable Object alarm), or the host taps Let a bot play. They get the seat back when they return. A room with nobody connected is deleted after 24 hours (`IDLE_MS`); its code then reads as not found. If the host leaves, hosting passes to the next player online (the new host sees a notice).
- Bot pacing: a bot plays one move per Durable Object alarm, 800 ms apart (`BOT_STEP_MS`), so every client sees each move as its own `state` update instead of one jump. The due time is kept in storage (`botAt`), so chats or reconnects don't delay or double a move.
- Data saver: a client that says `saver: true` in `hello` (the web app does when the setting is on) gets each `state` with only the newest 40 log lines plus `logFrom`, the number of lines before them (`slimState` in `packages/engine/src/saver.ts`). `useRoom` rebuilds a full-length log with `restoreLog`: lines the phone already has are kept, lines it never downloaded are empty strings, so every `log.length` comparison still works. The log screen hides the blanks and says how many are missing. A long game's update shrinks by about half at move 100 and about 90% at move 1000. The setting is read when the socket opens. The room list on Join also refreshes every 30 s (not 5) and never while the tab is hidden.
- Public rooms: when making a room the host can switch on "Show my room in the public list" (off by default). A small `Registry` Durable Object keeps one listing per open public lobby (code, host name, head count, nothing else); the Worker serves it at `GET /rooms` and the Join screen shows it. A room leaves the list when its game starts, when it fills or empties, or after 30 minutes without a change. Deploying needs the new `REGISTRY` binding and migration in `wrangler.toml`.
- Table talk: online games have a Chat button on the board. Players send one of a fixed list of quick replies (`QUICK_CHATS` in `packages/engine/src/chat.ts`, sent by index, so nothing is typed or moderated), one a second at most. The room keeps the last 30 and sends them to anyone who joins or rejoins. Add new replies at the end of the list only.
- Draughts rooms: the room maker picks Draughts on `/online` (or arrives from the Draughts screen with `#draughts`); `hello` then carries `game: 'draughts'`. Two seats. The server's seed also decides who plays Green (moves first), so it is not always the host. A player sends one step at a time (`dmove` with `from` and `to`, a slide or one jump of a chain), the room checks it with the same `play` the offline game uses and sends the whole game back as `dstate`; `seats[0]` is Green and `seats[1]` Gold. The room gives a person 60 seconds a step (`DRAUGHTS_MOVE_MS`); a step is played for them when it runs out, and after two in a row a bot (medium) takes the seat, which they can take back. A dropped player's seat is held like in the other games, and the host can hand it to a bot. Resigning ends the game at once. After a game, `rematch` asks to play again: the room starts a new game with the sides swapped once both people have asked (a bot always agrees), counts the finished game first, and checks the daily limit for each person who asks. Try it: `npm run host -w @lagos/rooms`, then `npm run e2e:draughts -w @lagos/rooms`. The screen is `components/DraughtsOnline.tsx`.
- Whot! rooms: picked on `/online` (or `#whot`); `hello` carries `game: 'whot'`. Two to four seats in join order. Whot! hides information, so the room never sends the game itself: each player gets `wstate` with `v`, their own view (`whot.viewFor`: their cards, a count for every other hand, the market count, the top card, whose turn, the shape asked for, the pick owed, who has left), and every hand is shown only once the game is over. The shuffle seed is the server's. A player sends `wplay` (a card id, and `want` with a Whot card) or `wdraw` (the pick owed, or one card; it ends the turn); the room checks it with the same `play` and `draw` the offline game uses. The room gives a person 45 seconds a move (`WHOT_TURN_MS`); a move is played for them when it runs out (the same choice a bot makes), and after two in a row a bot takes the seat, which they can take back. A dropped player's seat is held like in the other games, and the host can hand it to a bot. `resign` takes a player out (their cards go back under the market, they are skipped) and the last player left wins. `rematch` starts a new game with the same table, the first seat passed on, once every person has asked. Try it: `npm run host -w @lagos/rooms`, then `npm run e2e:whot -w @lagos/rooms`. The screen is `components/WhotOnline.tsx`, on the table shared with the offline game (`components/WhotTable.tsx`).
- `Game` takes an optional `remote` prop: moves go to the room and every new state comes back. Only the player whose turn it is gets controls.
- Set `NEXT_PUBLIC_ROOMS_URL` (for example `wss://lagos-tycoon-rooms.<you>.workers.dev`) for the web app; it defaults to `ws://localhost:8787`.
- Try it: `npm run dev:rooms`, then `npm run e2e -w @lagos/rooms` (joins, ready, start, turn checks, reconnect, host handover), and `npm run dev:web` in a second terminal.
