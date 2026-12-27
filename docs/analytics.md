# Analytics

Three things, built to cost nothing on the Cloudflare and Supabase free plans and to collect nothing about a person.

| | For | Where it lives |
|---|---|---|
| **Usage** | you: what is played, for how long, where players drop off | Cloudflare Analytics Engine, dataset `lt_usage` |
| **Server health** | you: rooms started, errors sent, requests refused | Cloudflare Analytics Engine, dataset `lt_server` |
| **Player stats** | the player: recent form, streak, time played | on their phone only (`localStorage`), never sent |

## What is collected, and what is not

Usage is **off until the player says yes** (a card on the game list, and a switch in Settings), and always off if the
browser sends Do Not Track or Global Privacy Control. It only runs in a build with `NEXT_PUBLIC_ROOMS_URL` set, so local
and Wi-Fi hosted builds never send anything.

An event is a name plus a few words and numbers from a fixed list. The list is in `packages/engine/src/analytics.ts`, and
the server drops anything outside it, so these cannot be stored: player names, room codes, tournament names, emails,
messages, IP addresses, locations, device details.

| Event | When | Fields |
|---|---|---|
| `app_open` | the app opens (once per tab session) | language, installed app or browser tab, app version |
| `screen` | a screen is shown | the screen (`/ludo`, `/room`, ...). Never the query, so never a room code |
| `game_start` | a game begins | game, mode, against bot / people on this phone / online, number of players |
| `game_finish` | a game is counted on the profile | the same, plus win or loss and how many seconds it took |
| `room_create`, `room_join` | an online room is made or joined | game |
| `invite_share` | an invite link is shared or copied | game, share or copy |
| `error` | the app hit an error | `js` or `promise`, and the screen. Never the message |

The only identifier is a random 16-character install id. It is not linked to the profile, the name or a sign-in, it is
there so "players per day" can be counted, and it is thrown away when the player says no (Settings, or "No thanks").

Games are counted the same way the profile counts them, so a game on a shared phone with several people is not counted. A
draw counts as not won. Online games are counted when the player leaves the room, so their length is the time since the
room started.

## What the server stores

Each event is one Analytics Engine data point. Columns are fixed, so queries can rely on them:

`lt_usage`: `index1` install id; `blob1` event, `blob2` game, `blob3` mode, `blob4` opponent, `blob5` result,
`blob6` language, `blob7` screen, `blob8` how/kind, `blob9` version; `double1` players, `double2` seconds,
`double3` installed app (1) or tab (0).

`lt_server`: `index1` and `blob1` event (`room_start`, `room_rematch`, `room_join`, `room_error`, `events_in`,
`events_rejected`, `origin_refused`); `blob2` game; `blob3` error code or reason; `double1` players; `double2` count.

Analytics Engine keeps data for three months and samples when there is a lot of it, so counts are `SUM(_sample_interval)`,
not `COUNT()`.

## Reading it

Create an API token with the **Account Analytics: Read** permission, then:

```
CF_ACCOUNT_ID=... CF_API_TOKEN=... npx tsx packages/engine/scripts/analytics-report.ts 7
```

The argument is the number of days (1 to 90, default 7). It prints active installs per day, games started and finished
(and the share finished), win rates and average length by game, modes, rooms and invites, top screens, languages, app
errors, and the server's rooms, errors and refused requests. The queries are in `packages/engine/src/analytics-report.ts`;
to use them in Grafana or the Cloudflare dashboard, copy the SQL from `reportQueries()`.

The SQL has been written against Cloudflare's documentation and its shape is tested, but it has not been run against a live
dataset. Run the report once after deploying; if a query is rejected the script says which one.

## Free plan budget

- Analytics Engine on Workers Free: 100,000 data points written and 10,000 queries a day.
- The app sends one batch (up to 20 events, a few hundred bytes) at most every minute or so, when 15 events have gathered,
  when the app is put away, or when the phone comes back online. A phone that plays for 30 minutes sends two or three
  requests. That is the budget to watch: the Worker's 100,000 requests a day are shared with the rooms server.
- Each event is one data point, and each batch adds one `events_in` health point, so 1,000 active players a day writing
  about 40 events each is about 40,000 data points.

## Turning it off

- For everyone: remove the two `[[analytics_engine_datasets]]` blocks from `apps/rooms/wrangler.toml`. `/events` then accepts
  and discards.
- For a build: leave `NEXT_PUBLIC_ROOMS_URL` unset. The card and the Settings switch do not appear and nothing is sent.

## For the privacy policy (Play Store, NDPA)

The policy page is built (`/privacy`, `components/screens/Privacy.tsx`) and uses the wording below. Change both together. This is a starting point, not legal advice. Have it checked before you publish.

> If you choose to share it, we collect anonymous usage data: which games are played, in which mode, against whom (a bot,
> people on the same phone, or online), how long they take, whether you won, which screen you are on, your language, and
> whether the app has errors. We link this to a random code made on your phone, not to your name, profile, account or
> sign-in, and we do not collect your name, messages, room codes, location or IP address. You are asked once and can change
> your mind in Settings, which also deletes the code. We honour your browser's Do Not Track setting. We use the data to see
> which games people enjoy, where they give up, and whether the servers are healthy. It is kept for up to three months.

Declare "App activity" (and "App info and performance" for errors) in the Play Console's Data safety form, as collected,
not shared, optional, and not linked to identity.

## Player stats

The profile shows recent form, the current and best winning streak, games this week, time played, the most played game and
online games, from the last 100 games finished on that phone (`apps/web/lib/history.ts`). They are never sent. They are not
part of what sign-in syncs, so a new phone starts with no history; the profile's totals (games and wins) do sync.
