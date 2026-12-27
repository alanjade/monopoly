# Deploying Lagos Tycoon (staging first)

What runs where:

| Piece | Where | Deploys from |
|---|---|---|
| Rooms server (`apps/rooms`) | Cloudflare Workers + Durable Objects | GitHub Actions (`.github/workflows/deploy.yml`) |
| Web app (`apps/web`) | Vercel | Vercel's Git integration |
| Sign-in and profiles | Supabase (optional; the game works without it) | by hand, once |

Staging and production are two separate Workers (`lagos-tycoon-rooms-staging` and `lagos-tycoon-rooms`). Each has its own Durable Object storage, so staging games never touch production.

## 1. Rooms server on Cloudflare

1. Create a free Cloudflare account. Note the **Account ID** (Workers & Pages page, right side).
2. My Profile, API Tokens, Create Token, use the **Edit Cloudflare Workers** template. Keep the token secret.
3. First deploy by hand, to learn your address:

       cd apps/rooms
       CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npm run deploy:staging

   Wrangler prints `https://lagos-tycoon-rooms-staging.<your-subdomain>.workers.dev`. The WebSocket address is the same with `wss://`.
4. Check it:

       node scripts/smoke.mjs wss://lagos-tycoon-rooms-staging.<your-subdomain>.workers.dev

   Three PASS lines mean the room list answers and a room can be created.

The free Workers plan is enough to start (Durable Objects are available on it, SQLite-backed, which is what the migrations in `wrangler.toml` use). Limits and costs are in `docs/deployment-plan.md`; the short version is about 100,000 Durable Object requests a day free, then the $5 a month plan.

## 2. Web app on Vercel

1. New Project, import the repo. Set **Root Directory** to `apps/web` and leave "Include source files outside of the Root Directory" on (the engine package lives in `packages/engine`).
2. Environment variables (Production and Preview):

       NEXT_PUBLIC_ROOMS_URL=wss://lagos-tycoon-rooms-staging.<your-subdomain>.workers.dev
       NEXT_PUBLIC_SUPABASE_URL=          (leave empty until step 3)
       NEXT_PUBLIC_SUPABASE_ANON_KEY=     (leave empty until step 3)

3. Deploy. Note the site address, for example `https://lagos-tycoon.vercel.app`.

## 3. Sign-in on Supabase (optional)

1. New project. Run `docs/supabase.sql` in the SQL editor.
2. Authentication, Emails, SMTP Settings: **turn on custom SMTP** (Resend, Brevo, SES or similar). This is required, not optional:
   - Supabase's built-in email sender is for testing only. It is limited to 2 emails an hour and only sends to people on your project team.
   - Without custom SMTP the email template cannot be edited, so you cannot put `{{ .Token }}` in it, and the one-time code never reaches players.
   - With custom SMTP the default limit rises to 30 emails an hour, and you can change it under Authentication, Rate Limits.
3. Authentication, Emails, Templates, Magic Link: put `{{ .Token }}` in the body so the email carries the code.
4. Put the project URL and the anon key (never the service_role key) in the two Vercel variables, and redeploy.
5. Send yourself a code from a Nigerian provider address (Gmail, Yahoo, a .ng domain) and check it lands in the inbox, not spam. Do this before inviting anyone.

On the free Supabase plan a project pauses after a week without activity. Move to Pro ($25 a month) before real users, or sign-in will silently stop working.

## 4. Let GitHub deploy the rooms server

Repository, Settings, Secrets and variables, Actions:

- Repository secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
- Settings, Environments: create `staging` and `production`. In each, add variables:
  - `ROOMS_URL`: the `wss://` address from step 1 (production gets its own, without `-staging`).
  - `WEB_ORIGIN`: the site address from step 2, no trailing slash. Only this site may open rooms from a browser (`ALLOWED_ORIGINS` in the Worker). Production refuses to deploy without it.

- Optional, to turn on accounts, the daily limit and tournaments on the Worker (each can differ between staging and production):
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and the repository secret `SUPABASE_SERVICE_KEY` (see `docs/limits.md`). Tournaments identify players by account, so without all three the tournament page answers "accounts off".
  - `TOURNAMENT_ADMINS`: the account ids of the people allowed to create and start tournaments, comma separated. Find an id in Supabase, Authentication, Users (the UID column). Left empty, nobody can create one; players can still join tournaments that exist. Changing it takes effect on the next deploy.
  - `GUEST_ONLINE_GAMES`: used by the `android` workflow only. The guest limit on online games is a build setting (`NEXT_PUBLIC_GUEST_ONLINE_GAMES`), so give the APK the same number as the website's Vercel setting, or guests are never stopped in the app. Empty: no guest limit.
  - `ADMOB_AD_UNITS` and `ADMOB_MAX_PER_DAY`: for the rewarded ad (docs/ads.md). `ADMOB_AD_UNITS` is the numeric id of your rewarded ad unit (the part after the `/`); without it a reward from any ad unit counts. `ADMOB_MAX_PER_DAY` defaults to 3.

Then:

- Every push to `main` runs the tests and deploys **staging**, then smoke-tests it.
- Pushing a tag like `v0.1.0` deploys **production**.
- Actions, deploy, Run workflow lets you pick either by hand.

`ALLOWED_ORIGINS` stops other websites from using your server from a browser. It does not stop a script that leaves out the Origin header, so treat it as a courtesy lock, not security. Real protection is the sign-in check on seats (still to do, below).

## 5. Play-test checklist (two real phones, mobile data)

- Create a room on one phone, join with the QR code on the other, and play a few turns.
- Turn Wi-Fi off on one phone for a minute and back on; it should keep its seat.
- Turn on Data saver and check a long game still shows the log.
- Let a turn timer run out; the cautious move should play.
- Open the site on a slow connection (browser dev tools, Slow 3G) and check the board loads.

## 6. Keep an eye on

- Cloudflare dashboard, Workers, your Worker, Metrics: Durable Object requests and duration. Check weekly; at about 70% of the daily free limit, move to the $5 plan.
- If rooms are staying awake (duration climbing much faster than requests), something is keeping a Durable Object busy; the plan's cost table shows how much that matters.
- Supabase: email deliveries and auth errors.

## Rolling back

- A bad deploy: Cloudflare dashboard, your Worker, Deployments, roll back to the previous version (or `npx wrangler rollback` in `apps/rooms`). Vercel has the same in its Deployments list.
- Durable Object migrations (`[[migrations]]` in `wrangler.toml`) cannot be undone. Never rename or delete a Durable Object class that has live rooms; add a new migration instead.

## Known gaps before real users

- The rooms server checks sign-in only for the daily limit on online games (`docs/limits.md`), and only when you switch that on. Seat tokens are random and private to each player. Guests are never checked by the server.
- `npm run e2e:origin` only makes sense against a server started with `ALLOWED_ORIGINS` (see the comment at the top of `apps/rooms/scripts/origin.mjs`).

## Analytics (optional)

`wrangler deploy` also creates the two Analytics Engine datasets (`lt_usage`, `lt_server`) on first write, so there is nothing
to set up. The web app only asks for and sends anonymous usage when `NEXT_PUBLIC_ROOMS_URL` is set. To read the numbers, see
`docs/analytics.md` (it needs an API token with **Account Analytics: Read**, which is not a deploy secret).

