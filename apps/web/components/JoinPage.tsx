'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { JoinScreen } from './screens/Online';
import { gameFromParam } from '@/lib/online';

/** The join screen, with the code from a scanned QR code (`/join?code=ABC234`) filled in. Read in the browser so the page can be exported as a plain file. */
function Inner() {
  const params = useSearchParams();
  return <JoinScreen initialCode={params.get('code') ?? ''} game={gameFromParam(params.get('game'))} from={params.get('from')} />;
}

export default function JoinPage() {
  return <Suspense fallback={null}><Inner /></Suspense>;
}
