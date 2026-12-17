import { Suspense } from 'react';
import { TournamentScreen } from '@/components/screens/Tournament';

export const metadata = { title: 'Lagos Tycoon · Tournament' };

/** The tournament comes from the address (`/tournament?name=lagos-open`), read in the browser, so the page can be exported as a plain file. */
export default function Tournament() {
  return <Suspense fallback={null}><TournamentScreen /></Suspense>;
}
