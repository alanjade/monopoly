# TODO

## Done
- [x] Core game screens match the design: buy (street, station, utility), rent, auction, jail, income tax, go-slow, trade, My properties, title deed, build, raise cash, event cards, bankruptcy, game over
- [x] Income tax choice (10% of cash or ₦200) in the engine and bots
- [x] "Go-slow on Third Mainland" card: pay ₦50 or miss a move
- [x] 60 second trade timer and 12 second auction timer (browser)
- [x] Counter-offers: the invited player can counter (up to 4 times per negotiation), bots haggle twice, and the offer screens show the round, what changed, a face-value balance and colour-set warnings
- [x] Ludo: tap a player to make them a person or a bot at any level in the middle of a game (levels are per bot and saved); pieces of one colour on one cell draw as one token with a count; several movable pieces on a cell open a "Which piece?" chooser; pieces that cannot move no longer block taps
- [x] Lagos Tycoon: bot levels can be changed from the pause menu (games on this phone)
- [x] Naija: a piece that captures goes straight home and the piece it captured goes back to its house (`RULES.naija.captureGoesHome`; Flex and Fasttrack keep the capturer on the square). The board walks the capturer to the cell, sends the victim back, then moves the capturer home; the capture message and the Naija rules line say so in all five languages
- [x] Ludo bots keep off an opponent's house exit in Naija (`exitThreat` in `packages/engine/src/ludo.ts`). Nothing is safe in Naija, so a piece coming out of the yard captures whatever stands on its start cell and the capturer goes straight home; the bots' danger check only saw pieces already on the track. Over 600 games per size against the old bot: 56% wins with 2 players and 55% with 4; pieces left on an opponent's exit at the end of a turn fell from 2.9 to 0.4 per 100 turns (2 players) and from 4.5 to 1.9 (4 players). Flex and Fasttrack are unchanged: their start cells are safe. Humans are not stopped from landing there
- [ ] Naija capture text (Pidgin, Yorùbá, Igbo, Hausa: `ludo.captureHome`, `ludo.r.captureHome`) needs a read-through by native speakers
- [x] Ludo game modes from the Naija / Flex / Fasttrack rules screenshots: Naija (two dice, all pieces home, another roll only on a double six, 8 pieces each with two players), Flex (one die, all pieces, another roll on a 6, capture or reaching home), Fasttrack (one die, first piece home wins, another roll on a 6 or capture, barrier in front of the home column until you have captured). Two, three or four players in every mode. Game over: Back returns to Ludo's start screen, not the games list
- [ ] Ludo modes: check my reading of two rules against the original game: (1) Fasttrack rule 5, "before capturing any opponent's piece, there is an obstacle on the block and pieces cannot pass": built as a barrier before the home column that opens for a player after their first capture (lifted for everyone if 30 rolls in a row cannot move); (2) Flex/Fasttrack capture: "the position of the player's piece remains unchanged": built as the capturing piece staying on the square it landed on. Naija no longer gives another roll for a capture or reaching home (rule 4 says only a double six)
- [x] Naija rule 3, "a piece cannot be captured if the remaining outcome cannot be used", now matters: a piece that captures goes straight home (see below), so it can no longer take the second die. `options` already makes a player use as many dice as the board allows, so a capture that would strand the other die is not offered when another order uses both dice (for example one piece out: play the 4 first, then capture with the 3). When no order can use both, the capture is offered. Tested in `test/ludo.test.ts`
- [x] Fasttrack-aware bot: tried (counts how many dice values would capture, how likely each piece is to be hit, parks or hunts while the barrier is shut, runs one piece once it is open) and also a Monte Carlo lookahead (30 playouts per move). Both landed level with the existing bot head to head (50.6% over 1,500 two-player games; 48 of 100 for the lookahead), while all of them beat a random mover 84% of the time. Fasttrack results come mostly from the dice, so the existing bot stays and nothing was added
- [x] Ludo setup offers 2 or 4 players only, so the four colours always share out evenly (two each, or one each). Three is no longer offered; the engine still plays three, and a game saved with three players can still be finished. The "three or four players" line in the Naija rules now says "four players" in all five languages (the Pidgin, Yorùbá, Igbo and Hausa edits need a native read-through, like the rest of the mode rules)
- [ ] Ludo mode rules and labels (Pidgin, Yorùbá, Igbo, Hausa) need a read-through by native speakers
- [ ] Ludo and pause-menu translations added in this round (Pidgin, Yorùbá, Igbo, Hausa) need a read-through by native speakers
- [ ] Counter-offer translations (Pidgin, Yorùbá, Igbo, Hausa) need a read-through by native speakers
- [x] Bot stalemate fixed: bots with ₦2,000 or more build past their house cap, so games finish
- [x] Tournaments: single-elimination brackets for two-player Draughts and Whot! (up to 16 players, byes, Whot! is best of three, a tiebreak after two draws, a no-show forfeits after 3 minutes). Engine in `packages/engine/src/tournament.ts` and `tournament-service.ts`, one `TournamentObject` per tournament in `apps/rooms`, match rooms report results themselves. Web: `/tournament?name=…` (`components/screens/Tournament.tsx`, `lib/tournament.ts`) lists players, joins, leaves, starts and draws the bracket with a link to your own match room; it looks again every 5 seconds. Create and Start show only to organisers (the server sends an `admin` flag; it is a display hint, the server still enforces it). The name page lists open, running and recently finished tournaments (`GET /tournaments`, kept in the room `Registry`; a finished one stays a day, an untouched one a week; the laptop host keeps its own list in memory, see the entry below). When your match is ready the page shows a banner with the time left before a no-show forfeits (the server sends `due` to the two players only), plays a sound and puts it in the tab title. Linked from the Draughts and Whot! online screen

## Rules and engine
- [x] Real rent table (from the Lekki Phase 1 deed: 8%, 30%, 83%, 150%, 208% and 250% of price by house level)
- [x] Forced jail fee on the third turn: pay, raise cash (debt phase) or go bankrupt

## Screens still to build
- [x] Rules, settings, pause, game log, tutorial, resume, bot difficulty, language, accessibility, splash (offline set)
- [x] Card deck (from the pause menu) and Free Parking (nothing to collect)
- [x] Tablet layouts (board, trade, properties), shown from 900px wide
- [x] Sound effects (synthesised in the browser with Web Audio, no files; the Sound toggle turns them off)
- [x] Translations, first pass: Pidgin, Yorùbá, Igbo and Hausa for Home, Resume, Settings, Language, Accessibility, Profile, Sign-in, the turn buttons, the Pause menu, Setup, Play online, Join, the Lobby, room problems, the offline and new-host notices, the decision screens (buy, auction, jail, tax, traffic, raise cash, trade review), My properties, the title deeds and build screens, Game over, and the event cards (rent, GO, jackpot, parking, jail, bankruptcy) (`lib/i18n/`). The Language screen switches as soon as a language is tapped
- [x] Translations, second pass: the Wi-Fi host screen, the trade builder, Rules, Tutorial and the table-talk replies (emoji replies stay as they are)
- [x] Translations, third pass: messages from the rooms server (shown by error code, never the server's English) and sign-in errors; a "game already started" reply after you are in is now a message, not a kick out of the room
- [ ] Translations: get a native speaker of each language to read `lib/i18n/{pcm,yo,ig,ha}.ts` (they are first drafts, and tone marks and dot-below letters matter)
- [x] Translations, fourth pass: the game log (shown translated, the engine still writes English so sounds and event cards keep working; a test plays bot games and fails on any line without a pattern), card titles and texts (by card id, amounts from the card), the game log and card deck screens
- [x] Translations, fifth pass: the board's screen-reader labels (who is where, who owns what, cash) and the level after the square on the rent card
- [ ] Translations: still English only: property and square names (Lagos place names; kept on purpose)
- [x] Screen reader hints: new log lines are read out and the board label lists owners, houses and cash
- [x] Data saver (online only; offline play downloads nothing): the room sends only the newest 40 log lines with each update, and the room list refreshes every 30 s instead of 5 (neither polls while the tab is hidden). Applies the next time you join a room (`npm run e2e:saver -w @lagos/rooms`)
- [x] Auction-on-decline and build-evenly are engine options (switches in Setup, shown on the Rules screen)
- [x] Turn timer option: "Time per move" (Off, 30, 60 or 90 s) in Setup and the online lobby; when it runs out the cautious move is played (browser clock; the auction and trade clocks are separate)
- [x] Online: play online, join (QR or code), lobby, room full / not found, new host notice, rejoin with token
- [x] Host on Wi-Fi or hotspot from a laptop or PC: `npm run host`, `/host` screen with QR code (the rooms server runs locally; `scripts/host.mjs`, `lib/lan.ts`). Tested with the room end-to-end script over a non-loopback address; not yet tried on real phones
- [x] Room logic is now portable: `RoomCore` in the engine, with the Durable Object and a plain Node host (`npm run host -w @lagos/rooms`) as thin wrappers; every `e2e:*` script passes on both
- [ ] Host from a phone (no laptop): first draft of the Android app is in `android-app/` (Capacitor + nodejs-mobile, UNBUILT, UNTESTED). Next: build it in Android Studio, fix what breaks, run the two-phone test in its README. Original notes: Remaining steps are in `docs/phone-hosting.md`
- [x] Make the room page static (read the code in the browser) so the web app can be exported to plain files
- [x] `e2e:bots` flakiness fixed: it now waits for the bot turn to finish and expects 2 or more updates (a short turn is roll then end). 10 runs in a row passed on the Node host
- [x] Public room list: the host can tick "Show my room in the public list"; open rooms appear on the Join screen (a registry Durable Object, `GET /rooms`; `npm run e2e:list -w @lagos/rooms`)
- [x] Reconnect: dropped player's seat is held 5 minutes (countdown on the turn screen), then a bot plays it; the host can call the bot sooner; the player takes the seat back by returning
- [x] Reconnect: a bot takes the seat after 2 missed turns in a row (needs a time per move; the player can take the seat back; `npm run e2e:missed -w @lagos/rooms`)
- [x] Reconnect: server clocks pause while the player they wait on is offline (the 5 minute seat hold applies instead) and restart in full on return (`npm run e2e:away -w @lagos/rooms`)
- [x] In-game chat: "Table talk" with quick replies only (from the design), online games, last 30 kept for rejoiners (`npm run e2e:chat -w @lagos/rooms`)
- [x] Profile (`/profile`, from Home): name, token colour, games, wins and win rate, saved on this phone; the name and colour start new games and online seats; a finished game is counted once (a resignation online counts as a game lost)
- [x] Sign in (`/signin`, from Profile): email one-time code through Supabase Auth, "Play as guest" skips it; the profile (name, colour, games, wins) is saved in a `profiles` table with row level security (`docs/supabase.sql`). Off until `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set. Tested against a mocked server only, not a live project
- [x] Sign in set up and tried on a real Supabase project (per Dev; the SQL in `docs/supabase.sql` was adjusted while doing it)
- [ ] Sign in, still open: delivery of the email code to Nigerian providers (custom SMTP if needed); phone/SMS sign-in is not built; the rooms server checks sign-in tokens for the daily limit, and `REQUIRE_SIGN_IN=1` refuses guests (off by default)
- [x] Leave room mid-game: Resign and leave on the pause menu (engine `resign`, room message `resign`)

## Tournaments
- [ ] Match-ready notice only works while the tournament page is open in a tab; a closed app or a phone in a pocket needs push notifications (the Android app could do this)
- [x] The match-ready countdown uses the server's clock: the tournament reply carries `now`, the page works out the phone's skew (middle of the round trip) and counts down to `due` by server time. A phone with the wrong time shows the right minutes; the forfeit itself was always the server's. Tested in `test/tournament.test.tsx`
- [ ] Never run on a real Worker: `TOURNAMENT_ADMINS` (comma separated account ids) must be set before anyone can create or start one, and the `TOURNAMENT` Durable Object binding has not been deployed yet
- [x] Draughts tournaments: the organiser picks the mode (Classic, Naija, International, Brazilian, Russian, Pool, Canadian) on the create form; the mode shows under the tournament title. Tested in `test/tournament.test.tsx`. The mode names reuse `draughts.mode.*`, so no new strings
- [ ] Native-speaker read of the `tour.*` strings in Pidgin, Yorùbá, Igbo and Hausa (first drafts, written by me; the words for knockout, bye, tiebreak and quarter-final need the most care)

- [x] Tournaments on the laptop host (`npm run host`): the tournament logic is now `TournamentCore` in `packages/engine/src/tournament-core.ts` (no Cloudflare in it); the Durable Object (`apps/rooms/src/tournament.ts`) and the Node host (`apps/rooms/node-host/host.ts`) are thin wrappers, like `RoomCore`. The host serves `/tournament/<name>` and `/tournaments`, opens each match room itself and reports results back. There are no accounts on a laptop host, so each phone makes a random ticket (`lan:…`, `lib/lan-ticket.ts`, kept in localStorage) and sends it where a sign-in token would go; `lanGate` (`packages/engine/src/lan-gate.ts`) tells players apart by it. It is used whenever the rooms server is on a private address or localhost, so a developer signed in to Supabase and running `wrangler dev` on localhost is also treated as a guest there. The organiser is whoever uses the computer that runs the host (a request from its own address), or the tickets listed in `TOURNAMENT_ADMINS`. Tested in `test/tournament-core.test.ts`, `test/lan-ticket.test.ts`, `test/tournament.test.tsx` and `npm run e2e:tournament -w @lagos/rooms` (start the host with `TOURNAMENT_ADMINS=lan:organiser-0001` first; the script resigns a Naija Draughts match and checks the champion)
- [x] Laptop-host tournaments survive a restart: each is saved to `DATA_DIR` (`npm run host` uses `.host-data/`; empty means memory only). On start the host reloads them, gives every open match a new room with the same code and a fresh 3 minute no-show clock. A game already under way in a match room starts again from the beginning (match rooms are not saved); finished matches and the bracket are kept. A tournament nobody touched for a week is deleted. Tested in `tournament-core.test.ts` and `npm run e2e:tournament-restart -w @lagos/rooms`
- [ ] Laptop-host tournaments: a ticket is not a password (anyone on the Wi-Fi can make one, and a player who clears the browser's data gets a new identity). Not tried on real phones yet

## Room server
- [x] One bot move per alarm, 800 ms apart, so the UI can animate (`BOT_STEP_MS` overrides it; `npm run e2e:bots -w @lagos/rooms`)
- [x] Trade expiry (60 s), auction bid (12 s) and time-per-move clocks on the server (alarm; `npm run e2e:clocks -w @lagos/rooms`)
- [x] Seat tokens: random per player, never sent to other players (not signed; tie to Supabase auth later)
- [x] Idle rooms: state is deleted 24 hours after the last person disconnects (alarm; `npm run e2e:idle`)

## Deploy
- [x] Deploy files: `docs/deploy.md`, `.github/workflows/deploy.yml` (staging on main, production on `v*` tags, smoke test after each), `scripts/smoke.mjs`, `ALLOWED_ORIGINS` origin lock on the rooms server (`npm run e2e:origin -w @lagos/rooms`)
- [ ] First real staging deploy (Cloudflare token, Vercel project, GitHub environment variables): nothing here has run on Cloudflare or Vercel yet, only locally
- [ ] Supabase custom SMTP (the built-in sender is limited to 2 emails an hour and the team only) and an inbox test from Nigerian providers
- [x] Upgrade Wrangler 3 to 4 (4.173.1) and rerun all `e2e:*` scripts: all pass locally; the first real deploy with Wrangler 4 is still untried

- [x] Stopped tracking the exported web build (apps/web/out is gitignored; rebuild with EXPORT=1 npm run build:web)

- [x] Daily limit on finished online games (default 5): counted by the rooms server for signed-in players, bonus game for a watched ad, "2 of 5 left" on the Online screen, a limit screen, and an optional guest limit on the phone (`docs/limits.md`). Off until the rooms server has the Supabase settings
- [ ] Limit: try it on the real Supabase project and a real Worker (the tests use a fake Supabase); set the `SUPABASE_SERVICE_KEY` secret; decide the guest limit
- [ ] Limit: a real rewarded ad (AdMob in the Android app, checked on the server) and a paid no-limits option (Paystack or Flutterwave). Until then the ad button says ads are not available
- [ ] Limit: sponsored squares and branded cards for Lagos brands (the idea with the most upside)

## Ludo
- [x] UI first: `/ludo` screen (SVG board, dice, four player pills, glowing movable pieces, win overlay), Home button, strings in all five languages. The yo/ig/ha/pcm strings are my drafts: have a native speaker check them.
- [x] Ludo rules, board geometry and bots (cautious, balanced, aggressive) are in `packages/engine/src/ludo.ts` with a seeded die (`ludo.rollRandom`), tested; the screen picks the bot level
- [x] Ludo setup screen (2 to 4 players, each a person or a bot, names, bot level), pass and play on one phone, saved game with Continue, Play again
- [x] Ludo plays with two dice: each die is one move, a 6 on either leaves the yard, both must be used when possible, in Naija a double six rolls again (capture and reaching home no longer do; see the game modes entry above), a third double six is lost
- [x] Ludo is for 2 or 4 players: with 2, each has two opposite colours and spends the dice on either
- [x] Ludo online rooms: `RoomCore` is game-aware (`game: 'ludo'`, 4 seats, host picks Naija/Flex/Fasttrack), server owns the dice, 45 s turn clock with missed-turn handling, bots fill empty or dropped seats, resign hands the win on (`ludo.resignPlayer`). Web: `LudoOnline`, a Ludo chip on `/online` (or `/online#ludo`), public list shows "Ludo". Tested in engine, web and `npm run e2e:ludo`
- [x] Ludo setup screen has a "Play online" link to `/online#ludo`
- [ ] Native-speaker check of `online.game*`, `ludo.leave`, `ludo.away`, `ludo.online`
- [x] `test/ludo-sum-screen.test.tsx` was stale: auto-move now plays a piece that lands in the same place either way, so there is no "Both dice together" button to tap in those two cases. The test now checks the piece is moved for you
- [x] Ludo pieces hop square by square, with sounds for dice, moves, captures, home and win, and a Sound button on the board
- [x] Ludo in-game Rules button: a dialog with a one-line how-to-play and the current mode's rules (`ludo.rules`, `ludo.howTo`, `ludo.close`; native-speaker check needed for yo/ig/ha/pcm)
- [x] Ludo tutorial: a "How to play" button on Ludo's setup screen opens a guided practice game (`LudoTutorial`): roll a 6, leave the house, move, capture; dice are fixed so every step works. Tested in `test/ludo-tutorial.test.tsx`; the new `ludo.l.*`, `ludo.learn`, `ludo.next` strings in yo/ig/ha/pcm need a native-speaker check
- [x] Ludo balance check (`npx tsx packages/engine/scripts/ludo-sim.ts`, 300 bot games per mode and size): no game stalls; win rates are near even (the first seat is a little ahead in 4-player Flex, 31% against 22 to 25%); Naija 2p ~106 rolls, Naija 4p ~84, Flex 2p ~172, Flex 4p ~419 (long), Fasttrack 2p ~84, 4p ~137. Bot levels: cautious ~38%, balanced ~38%, aggressive ~25% (it loses most captures' races), so "aggressive" is not a harder bot
- [ ] Ludo tuning, decide: Flex 4p is long (about 105 rolls per player): shorten it (fewer pieces, or a barrier like Fasttrack's) or leave it; and whether bot levels should be easy/medium/hard rather than personalities (bonus roll on capture or home is on; blocks are not; one player holding two colours in a 2-player game is not)
- [x] Bot levels are fixed at setup in every mode: the Lagos Tycoon pause menu no longer has a "Bot level" section (Ludo already had none in-game; online unchanged). The `pause.botLevel` string is removed from all five languages
- [x] Resign in both games on one phone. Lagos Tycoon: the pause menu has Resign next to Leave (the person at the table; the others play on, a winner is declared when one is left, and if no person is left the game ends and counts as a loss). Ludo: a Resign chip on the board asks first, then takes that player's colours off (the last player left wins; no person left ends the game). Tested in `test/resign-local.test.tsx`. New strings `ludo.resign`, `ludo.resignConfirm`, `ludo.resignYes` in yo/ig/ha/pcm need a native-speaker check
- [x] Draughts: English rules on 8×8 (compulsory capture, multi-jumps one hop at a time, crowning), a bot at three levels (changeable in the game), pass and play, rules dialog, resign, save and resume, picker tile
- [x] Draughts online rooms (two players, a 60 second clock a step, bots for away players, resign), listed in the public rooms
- [x] Draughts: Undo against the bot (back to before your last turn, kept when you leave and come back) and an online Play again button (both people ask, sides swap, it counts as a new game for the daily limit)
- [x] Draughts: flying kings (the default; One-step kings is a setup option and a game saved earlier keeps its own rule). Online rooms and rematches use flying kings
- [x] Draughts: local-rule options in setup (men capture backwards; majority capture, the longest run of captures is compulsory). Off by default, one phone only for now (online too: the host switches them in the lobby, classic mode only). Translations are first drafts
- [ ] Draughts translations (Pidgin, Yorùbá, Igbo, Hausa) need a read-through by native speakers, especially the rules text and the words for a man and a king

## Ayò
- [x] How to play practice from the setup screen (sow, capture, capture backwards, feeding an empty row). Tested in `test/ayo-tutorial.test.tsx`
- [x] Online rooms: two players, 60 second move clock, bot for away players, resign, rematch, daily limit. Server in `room.ts`, screen `AyoOnline`, `npm run e2e:ayo -w @lagos/rooms`
- [ ] Native-speaker check of `ayo.l.*` and `online.gameAyo` in Pidgin, Yorùbá, Igbo and Hausa

## Snakes and Ladders
- [x] Pass and play with bots, 2 to 4 players, save and resume, profile record (`/snakes`)
- [x] Online rooms (with a Play online button on the start screen): 2 to 4 players, the room rolls the die (30s turn clock, a bot takes over after two missed turns), resign skips your counter, rematch with whoever stayed (`e2e:snakes`)
- [ ] Native-speaker read of the `snakes.*` strings and `online.gameSnakes` in Pidgin, Yorùbá, Igbo and Hausa (first drafts, written by me)

## Whot!
- [x] Whot! engine (`packages/engine/src/whot.ts`, exported as `whot`): the 54-card deck, six cards each, match shape or number, 1 Hold on, 2 Pick two and 5 Pick three (a same-number card passes the pick on), 8 Suspension, 14 General market (everyone else picks one, you play again), 20 Whot (name the shape), a seeded shuffle, three bot levels. When the market is empty and someone must pick, the game ends and the lowest hand wins. Tested in `test/whot.test.ts` (rules, plus 25 bot games per level and size that must finish with legal moves only)
- [x] Whot! screen (`/whot`, `components/WhotGame.tsx`): setup (2 to 4 players, you against bots, bot level), table with the market, the top card and the shape asked for, your hand with the playable cards lifted, a shape chooser for Whot, last-card badge, rules dialog, saved game with Continue, counted in the profile. A tile on the game picker
- [x] Whot!, its tutorial and the Draughts local rules translated (first drafts)
- [ ] Native-speaker read of those `whot.*`, `draughts.r.backward`, `draughts.r.majority` strings in Pidgin, Yorùbá, Igbo and Hausa
- [ ] Whot! rules to confirm against how you play it: General market (built as: others pick one, then you play again), pick passing (built as: only the same number passes it on), game end on an empty market (built as: lowest hand wins, no reshuffle), no "Check up" call; the "Last card" penalty is a house rule, below
- [x] Whot! house rule "Call Last card or pick two" (off by default): armed with a button before the play; bots and timed-out moves always call. Pidgin, Yorùbá, Igbo and Hausa strings (`whot.rule.lastCard`, `whot.r.lastCard`, `whot.ev.missed`) are first drafts
- [ ] Native-speaker read of those three "Last card" strings
- [x] Whot! online rooms: two to four players, each sent only their own view (`wstate`), a 45 second move clock with a bot taking over after two missed moves, seat hold and bot hand-over like the other games, resign (the last player left wins), rematch, counted against the daily limit. Server in `room.ts`, tests in `room.test.ts` and `whot-online.test.tsx`, `npm run e2e:whot -w @lagos/rooms`
- [x] Whot!: card motion (a played card drops onto the pile, dealt and picked cards slide into the hand; off with reduced motion)
- [x] Whot!: sounds for each move (card laid, special card, market pick, penalty, win), through the Sound setting
- [x] Whot!: a "How to play" tutorial from the setup screen (five guided taps: match, pick, a 2, the Whot card). Its text in Pidgin, Yorùbá, Igbo and Hausa is still English and needs translating
- [x] Whot!: a time per move for offline games (Off/20/30/45s, default 30; when it runs out a move is played for the person; paused while the rules are open)
- [x] Whot!: a rematch no longer waits for a player who has left: their seat goes to a bot for the new game (Draughts keeps the old rule: it has only two seats)
- [x] Site would not load on some networks: the page loaded Google Fonts with a render-blocking stylesheet, so where `fonts.googleapis.com` is blocked or slow it stayed blank until a timeout. Inter and Space Grotesk (latin and latin-ext, for the Yoruba and Igbo letters) are now bundled from `@fontsource/*` and served from our own origin. No third-party host is left in the page
- [ ] Still to check on a bad network: whether the host names themselves are blocked (`*.vercel.app` for the site, `*.workers.dev` for rooms). If so, put both behind a custom domain
- [x] Whot! cards redrawn in the classic style: cream card in a red frame, the number and a small shape in two corners (the lower pair upside down), a big solid shape in the middle, and "WHOT" with 20 on the Whot card. Shapes are SVG (`ShapeIcon`) so they look the same on every phone. The card back and the table are unchanged
- [x] Whot! house rules, chosen when a game starts (setup screen on one phone, host's lobby online; the classic game is the default): "Pass on Pick two and Pick three" (switch it off and a 2 or 5 cannot be passed on, whoever is hit picks the lot) and "Defend Pick three with a 5" (a 5 on Pick three cancels it, nobody picks, play moves on). A rematch keeps the rules, older saves play the classic game, and the in-game Rules dialog lists the switched-on rules. `WhotRules` in `whot.ts`, tests in `whot.test.ts`, `room.test.ts`, `whot-rules.test.tsx`. The new `whot.*` strings are English in every language for now
- [x] Whot! house rules online: the host sets them in the lobby (`wrules`), the room keeps them in the lobby data, and every player sees them before Start (read-only for guests). Start uses what the lobby holds. Checked with real sockets on the Node host
- [x] Whot!'s setup screen has a "Play online" button to `/online#whot`, like Ludo and Draughts already had. Lagos Tycoon reaches online play from the home screen
- [x] Profile is not part of Lagos Tycoon: it is on the game list and in Settings, Back returns to where it was opened from, and Ludo and Draughts results now count too (the record is still one total across all games)
- [x] Room invite links name the game (`/join?code=…&game=ludo`), and the share message and join screen say which game it is
- [x] Profile record per game, synced in `profiles.games_by_kind`. Run the `alter table` line in `docs/supabase.sql` on the real project; until then only totals sync
- [ ] Pidgin, Yorùbá, Igbo and Hausa wording for the new texts (`lobby.shareText`, `join.titleGame`, the profile colour label) needs a native-speaker read
- [x] Front page: a Settings button next to Profile, so both are reachable from every game
