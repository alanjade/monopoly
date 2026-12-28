'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import RoomView from './RoomView';
import { RoomProblem } from './screens/Online';
import { isCode } from '@/lib/online';

/** The room screen. The code comes from the address (`/room?code=ABC234`), read in the browser, so the page can be exported as a plain file. */
function Inner() {
  const params = useSearchParams();
  const raw = params.get('code') ?? '';
  const code = raw.toUpperCase();
  const g = params.get('game');
  const game = g === 'ludo' ? 'ludo' : g === 'draughts' ? 'draughts' : g === 'whot' ? 'whot' : g === 'ayo' ? 'ayo' : g === 'snakes' ? 'snakes' : g === 'tictactoe' ? 'tictactoe' : 'monopoly';
  if (!isCode(code)) return <RoomProblem error={{ t: 'error', code: 'not_found', message: 'Not found' }} code={raw.slice(0, 6)} game={game} />;
  const isNew = params.get('new') === '1';
  return <RoomView code={code} create={isNew} listed={isNew && params.get('public') === '1'} game={game} />;
}

export default function RoomPage() {
  return <Suspense fallback={null}><Inner /></Suspense>;
}
