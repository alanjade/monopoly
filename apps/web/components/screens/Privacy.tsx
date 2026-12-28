'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useT } from '@/lib/use-t';

/** The date this wording was last changed. Change it whenever the text below changes. */
export const PRIVACY_UPDATED = '27 December 2026';

/** Where people write about their data. Set `NEXT_PUBLIC_PRIVACY_EMAIL` in the web build; until then the page points to the Google Play listing. */
const contactEmail = (): string => (process.env.NEXT_PUBLIC_PRIVACY_EMAIL ?? '').trim();

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: 22 }}>
      <h2 style={{ fontSize: 18, margin: '0 0 6px' }}>{title}</h2>
      {children}
    </section>
  );
}

const P = ({ children }: { children: ReactNode }) => <p style={{ fontSize: 15, lineHeight: 1.5, margin: '0 0 8px' }}>{children}</p>;
const UL = ({ children }: { children: ReactNode }) => <ul style={{ fontSize: 15, lineHeight: 1.5, margin: '0 0 8px', paddingLeft: 20 }}>{children}</ul>;

/**
 * The privacy policy, in English only: it is a legal text, and a translation of it needs a proper review. Written from what the code
 * actually does (see docs/analytics.md and docs/ads.md); keep it in step with them. A starting point, not legal advice.
 */
export function PrivacyPage() {
  const t = useT();
  const email = contactEmail();
  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <h1>Privacy policy</h1>
      <P>DiceN’Cards (also shown as Lagos Tycoon) is a set of board and card games: Lagos Tycoon, Whot!, Ludo, Draughts, Ayo, Snakes and Tic-tac-toe. This policy covers the website and the Android app. Last updated: {PRIVACY_UPDATED}.</P>
      <P>The short version: you can play without an account, offline play sends nothing anywhere, and we do not sell your data.</P>

      <Section title="What stays on your phone">
        <P>These are saved on your device only, and are never sent to us unless a section below says so:</P>
        <UL>
          <li>your settings (language, sound, accessibility), your player name and token colour;</li>
          <li>your games, wins and the record of your last 100 finished games, which feed the stats on your profile;</li>
          <li>games you have saved to carry on later;</li>
          <li>random codes made on your phone to recognise it (for example when it hosts or joins a Wi-Fi room, or if you choose to share usage statistics).</li>
        </UL>
        <P>Clearing the app’s data or your browser’s site data removes all of it. Playing against bots or other people on the same phone does not use the internet.</P>
      </Section>

      <Section title="Playing online or on Wi-Fi">
        <P>When you create or join a room, your player name, token colour, your moves and the quick-reply messages of “Table talk” are sent to the rooms server so the other players can see them. Room codes identify the room. The server keeps the last 30 table-talk messages so that someone who reconnects can catch up. There is no free-text chat.</P>
        <P>A room hosted over Wi-Fi or a hotspot runs on the host’s own phone or computer, and the data stays on that local network.</P>
        <P>Other players in a room see the name and colour you chose. Pick a name you are happy for them to see.</P>
      </Section>

      <Section title="Signing in (optional)">
        <P>You can play as a guest. If you sign in, we ask for your email address and send you a one-time code. We then store, against your account:</P>
        <UL>
          <li>your email address;</li>
          <li>your profile: name, token colour, number of games and wins, and your record in each game;</li>
          <li>how many online games you have finished each day, and any bonus games you earned by watching an ad.</li>
        </UL>
        <P>We use this to keep your profile when you change phone, and to apply the daily limit on online games. Signing out does not delete it; you can delete the account from your Profile, see “Your choices and rights” below.</P>
      </Section>

      <Section title="Anonymous usage statistics (optional)">
        <P>Only if you choose to share it, we collect anonymous usage data: which games are played, in which mode, against whom (a bot, people on the same phone, or online), how long they take, whether you won, which screen you are on, your language, and whether the app has errors. We link this to a random code made on your phone, not to your name, profile, account or sign-in, and we do not collect your name, messages, room codes, location or IP address.</P>
        <P>You are asked once and can change your mind in Settings, which also deletes the code. We honour your browser’s Do Not Track and Global Privacy Control settings. We use the data to see which games people enjoy, where they give up, and whether the servers are healthy. It is kept for up to three months.</P>
      </Section>

      <Section title="Ads">
        <P>The app is free and may show ads from Google:</P>
        <UL>
          <li><b>On the website</b>, Google AdSense can show a banner on the game list and the “Play online” screen, never during a game. We ask for non-personalised ads. Google may still use cookies or similar technology to show and measure them.</li>
          <li><b>In the Android app</b>, Google AdMob can offer a rewarded video: if you choose to watch one to the end, you get a bonus online game. Google may collect your device’s advertising ID and other device information to show and measure ads, as described in its own policy.</li>
        </UL>
        <P>We do not give Google your name, email or game data for ads. See <a href="https://policies.google.com/technologies/partner-sites" rel="noopener noreferrer">how Google uses information from sites and apps that use its services</a>. You can reset or switch off your advertising ID in your phone’s Google settings.</P>
      </Section>

      <Section title="Permissions in the Android app">
        <UL>
          <li><b>Internet, network and Wi-Fi state</b>: to play online and to host or join a room on your network.</li>
          <li><b>Camera</b>: only to scan a room’s QR code, and only after you tap the scan button. Pictures are not saved or sent.</li>
          <li><b>Notifications, foreground service and keep awake</b>: so a room you host over Wi-Fi keeps running while the screen is off.</li>
        </UL>
        <P>The app does not ask for your contacts, location, microphone or photos.</P>
      </Section>

      <Section title="Who handles the data">
        <P>We use these services to run the app. They process data for us, and each has its own privacy policy:</P>
        <UL>
          <li>Cloudflare, to run the online rooms and receive the anonymous usage statistics;</li>
          <li>Supabase, for sign-in and saved profiles;</li>
          <li>Vercel, to host the website;</li>
          <li>Google, for ads (see above).</li>
        </UL>
        <P>Like any online service, they receive technical data such as your IP address when your device connects. We do not sell your personal data, and we only share it where the law requires.</P>
      </Section>

      <Section title="How long we keep it">
        <UL>
          <li>On your phone: until you clear it.</li>
          <li>Account and profile: until you ask us to delete them.</li>
          <li>Anonymous usage statistics: up to three months.</li>
          <li>Online room data: only as long as the room is needed to play it.</li>
        </UL>
      </Section>

      <Section title="Your choices and rights">
        <P>You can use the app without an account, switch usage sharing off in Settings, skip the rewarded ads, and clear the data on your phone at any time.</P>
        <P>Under the Nigeria Data Protection Act 2023 (and similar laws where you live) you can ask to see the personal data we hold about you, have it corrected or deleted, withdraw your consent, or object to how it is used. To delete your account and its profile, open Profile in the app and tap “Delete account” (or write to us from the email address you signed in with). Deleting the account also deletes its profile, daily counts and ad-reward records, and does not touch what is saved on your phone. You can also complain to the Nigeria Data Protection Commission.</P>
      </Section>

      <Section title="Children">
        <P>The app is meant for a general audience and is not directed at children under 13. We do not knowingly collect personal data from them. If you think a child has given us any, contact us and we will delete it.</P>
      </Section>

      <Section title="Changes to this policy">
        <P>If we change how we handle data we will update this page and the date at the top. Please check back from time to time.</P>
      </Section>

      <Section title="Contact">
        {email
          ? <P>Questions or requests about your data: <a href={`mailto:${email}`}>{email}</a>.</P>
          : <P>Questions or requests about your data: use the developer contact on our Google Play listing.</P>}
      </Section>

      <Link href="/settings" className="btn orange spacer">{t('common.back')}</Link>
    </main>
  );
}
