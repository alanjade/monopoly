# Ads

Two kinds, set up separately. Both stay **off** until you give them your own ids, so nothing changes for players until then.

## 1. Rewarded ad for a bonus game (AdMob, Android)

The "Watch an ad for one more game" button on the daily-limit screen. Players cannot be trusted to say they watched an ad, so the **server** grants the bonus, and only after Google confirms the ad (AdMob server-side verification, SSV).

How it works:

1. The app asks AdMob for a rewarded ad and passes the player's account id with it.
2. The player watches the ad to the end.
3. Google calls `https://<your worker>/admob-ssv?...` with a signed address. The Worker checks Google's signature (`packages/engine/src/admob-ssv.ts`), then calls the `grant_ad_bonus` SQL function once per ad (a repeat never counts twice) up to `ADMOB_MAX_PER_DAY` a day.
4. The app waits a few seconds for the bonus to appear in `/limit`, then lets the player join.

Set up:

- Run the `ad_rewards` / `grant_ad_bonus` part of `docs/supabase.sql` in Supabase.
- In AdMob, create the app and a **rewarded** ad unit. In the ad unit's settings turn on server-side verification and set the callback URL to `https://<your worker>.workers.dev/admob-ssv`.
- Worker settings (`apps/rooms/wrangler.toml`, or the deploy workflow): `ADMOB_MAX_PER_DAY` (default `3`) and, recommended, `ADMOB_AD_UNITS` set to your rewarded unit's numeric id (the part after the `/`) so rewards from other units are refused.
- Android app: `ADMOB_APP_ID=ca-app-pub-xxxx~yyyy npm run sync -w lagos-tycoon-android` writes the app id into the manifest. In the web build set `NEXT_PUBLIC_ADMOB_REWARDED_ID=ca-app-pub-xxxx/zzzz`. Without them Google's **test** ids are used (test ads, no money).

**app-ads.txt.** AdMob checks `https://<your site>/app-ads.txt` on the developer website entered on the app's Google Play listing before it fills ads. It is served for you, with the same line as `ads.txt`, from `NEXT_PUBLIC_ADSENSE_CLIENT` or, without it, from the publisher inside `NEXT_PUBLIC_ADMOB_REWARDED_ID` (`ca-app-pub-<publisher>/<unit>`). Put the site's address on the Play listing, then in AdMob open the app and use "Check for updates" under app-ads.txt. Not served from the Wi-Fi hosted copy.

`AD_REWARD=test` still exists for trying the button without ads. Never leave it on in production.

**Known gap.** The daily limit only applies to the online rooms on the Cloudflare Worker, played from the website. The Android app in this repo is the Wi-Fi hosting app: it plays on local rooms, which have no limit, so players there never see the limit screen. For the rewarded ad to reach players, the Android app needs a way into the online rooms (for example opening the hosted site inside the app). Until then the rewarded ad code is ready on the server and in the page, but nobody can trigger it on a phone.

Not tested on a device: the AdMob plugin calls in `apps/web/lib/ads.ts` (`prepareRewardVideoAd` with `ssv`, the `onRewardedVideoAdReward` event) follow the `@capacitor-community/admob` docs and need one real run on a phone with test ads.

## 2. Banner ads on the website (Google AdSense)

A banner on the game picker and on the Play online screen, never during a game.

- Apply for AdSense with your site's domain. Ads only show once Google approves it.
- Set these in the web build (Vercel project settings): `NEXT_PUBLIC_ADSENSE_CLIENT=ca-pub-xxxxxxxxxxxxxxxx`, and the slot ids of two ad units: `NEXT_PUBLIC_ADSENSE_SLOT_HOME` and `NEXT_PUBLIC_ADSENSE_SLOT_ONLINE` (digits only).
- `https://<your site>/ads.txt` is served for you from the client id. AdSense checks it.
- The privacy policy AdSense and the Play Store ask for is at `https://<your site>/privacy`. Set `NEXT_PUBLIC_PRIVACY_EMAIL` in the web build so the page shows a contact address (until then it points to the developer contact on the Play listing).
- Not shown in the Android app (AdSense is for websites) or in a copy hosted over Wi-Fi.
- **Consent.** Ads are requested as non-personalised, because the app has no consent banner. If you want personalised ads, or serve players in the EEA, UK or Switzerland, add a consent tool (Google's Funding Choices is free in AdSense) and the privacy policy page AdSense asks for.

## 3. Rewarded ad on the website (H5 Games Ads)

The same "Watch an ad" button, in a browser. Off until all of this is done:

1. Get the site approved for AdSense, then apply for H5 Games Ads (https://developers.google.com/ad-placement/docs/beta). Approval is not guaranteed.
2. Run the `ad_rewards` / `grant_ad_bonus` part of `docs/supabase.sql` in Supabase (the same as for the app).
3. Web build (Vercel): `NEXT_PUBLIC_ADSENSE_CLIENT` and `NEXT_PUBLIC_WEB_REWARDED=1`. While testing add `NEXT_PUBLIC_ADSENSE_TEST=1`, and remove it before players see it.
4. Deploy variable `AD_REWARD=web`.

**Weaker than the app.** Google sends the server nothing for a web ad, so the server believes the browser. A technical player could claim bonus games without watching. The most they can get is `ADMOB_MAX_PER_DAY` a day, shared with app ads.

## Checking it

- `npm test`: the signature check (with generated keys), the grant, the limit screen with a fake ad plugin, and the banner's on/off rules.
- Real run: the SSV test button in the AdMob console, a real signed-in phone with test ads, and the `ad_rewards` table in Supabase.
