# Daily limit on online games

Players get **5 finished online games a day**. After that they can watch an ad for one more, wait for midnight (Lagos time), or play offline. Offline games (pass and play, and games against bots) are never limited or counted.

## What counts

- A game counts for every **signed-in human** at the table when it **finishes** (a winner is declared), or when that player **resigns** after it has started.
- A started game that everyone walks away from counts for the people who played it, when the room is cleaned up. (Without this, quitting just before the end would dodge the limit.)
- A room that never started counts for nobody. Bots never count. Coming back to a seat you already have is never blocked.
- The limit is checked only when someone takes a **new seat** (creates or joins a room). A game in progress is never interrupted.
- The day is the calendar day in Lagos (UTC+1, no daylight saving).

## How it works

- The web app sends the player's sign-in token with its hello message. The room server asks Supabase who the token belongs to, so the player cannot claim to be someone else.
- Counts live in Supabase table `daily_games`, written only by the room server through three functions (`docs/supabase.sql`). A player can read their own row, and cannot change it.
- If Supabase cannot be reached, play goes on (the limit fails open) and a game that could not be counted is counted at the next chance.
- When a finished game was a signed-in player's last free one, the room tells that player right after counting it (a `limit` message), and the app shows a small notice over the finished game: "That was your last free game today", with the time until more. It never interrupts a game, and it is only said to the player it is about, once per finished game. Starting another online game then shows the full limit screen (watch an ad, or wait).
- `GET /limit` on the rooms server gives the player's numbers (shown as "2 of 5 free online games left today"). `POST /bonus` gives one more game.
- The Wi-Fi and phone hosts have no gate, so they have no limit.

## Switching it on

The limit is **off** until the rooms server has all three of these:

| Setting | Where | Value |
|---|---|---|
| `SUPABASE_URL` | Worker variable (GitHub: repository variable `SUPABASE_URL`) | `https://xxxx.supabase.co` |
| `SUPABASE_ANON_KEY` | Worker variable (GitHub variable) | the public anon / publishable key |
| `SUPABASE_SERVICE_KEY` | **Worker secret** (GitHub: repository secret `SUPABASE_SERVICE_KEY`) | the service_role key. Never put it in a variable, in the web app, or in git |

Optional: `FREE_ONLINE_GAMES` (default `5`; `0` means no limit but games are still counted).

By hand: `cd apps/rooms && npx wrangler secret put SUPABASE_SERVICE_KEY`, then deploy with the two variables. The deploy workflow does the same from the GitHub settings above.

Run the SQL part of `docs/supabase.sql` (the `daily_games` section) in Supabase first.

## Guests

A guest has no account to count against, so the server cannot limit them. The app can limit guests on their own phone: set `NEXT_PUBLIC_GUEST_ONLINE_GAMES` in the web app (for example `1`). They then see "Sign in to keep playing online" after that many games a day. This is an honest-player check only: clearing the app's data resets it. Leave it empty for no guest limit. The Android app is a separate build: give the `android` workflow the same number in the `GUEST_ONLINE_GAMES` environment variable, or guests are limited on the website but not in the app.

The signed-in limit needs nothing extra in the app: its "Play online" goes to the same Worker as the website (`NEXT_PUBLIC_CLOUD_ROOMS_URL`, from `ROOMS_URL`), which allows the app's own address (`http://127.0.0.1:8787`) in `ALLOWED_ORIGINS`, counts the player's games by their sign-in, and the app shows the same limit screen.

To close that gap, set the Worker variable `REQUIRE_SIGN_IN` (GitHub: repository variable) to `1`. Guests are then refused when they create or join an online room and are asked to sign in. It needs the three Supabase settings, and should stay off until email codes reliably reach your players. Coming back to a seat you already have is never blocked, and play goes on if Supabase cannot be reached.

## The ad button

The "Watch an ad for one more game" button calls `POST /bonus`. Until a real rewarded ad is wired in, the server answers "ads not available yet" and the player sees that. For testing only, `AD_REWARD=test` makes the button grant the bonus game for free. **Never leave `AD_REWARD=test` on in production.**

A real rewarded ad (AdMob) is checked on the server before a bonus is granted, or players could fake having watched one. See `docs/ads.md`.

## Checking it

- `npm test`: the limit rules, the Supabase calls (against a fake), and the app screens.
- `npm run e2e:limit -w @lagos/rooms`: plays whole games through the real Worker against a fake Supabase (start `wrangler dev` with the variables in the comment at the top of `apps/rooms/scripts/limit.mjs`).
- On a real project, the tests in this repo cannot replace one real run: sign in, finish a few games, and look at the `daily_games` table.

## Not built yet

- A paid "no limits" option (Paystack or Flutterwave).
- A leaderboard or anything else that reads other players' counts.
