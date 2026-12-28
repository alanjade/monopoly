'use client';

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/use-t';

export interface MatchScore { wins: Record<number, number>; draws: number }
const NONE: MatchScore = { wins: {}, draws: 0 };

/**
 * Wins and draws across rematches, kept only while the game's screen is open. `winner` is the id of whoever won (null for a
 * draw): a seat for a one-phone game, a player id online, where sides can swap. While not `active` (on the setup screen) the
 * score is cleared, so the next match starts from nothing.
 */
export function useMatchScore(active: boolean, over: boolean, winner: number | null): MatchScore {
  const [score, setScore] = useState<MatchScore>(NONE);
  const counted = useRef(false);
  useEffect(() => {
    if (!active) { counted.current = false; setScore(NONE); return; }
    if (!over) { counted.current = false; return; }
    if (counted.current) return;
    counted.current = true;
    setScore((s) => (winner === null ? { ...s, draws: s.draws + 1 } : { ...s, wins: { ...s.wins, [winner]: (s.wins[winner] ?? 0) + 1 } }));
  }, [active, over, winner]);
  return score;
}

export function ScoreLine({ score, players }: { score: MatchScore; players: { id: number; name: string }[] }) {
  const t = useT();
  return (
    <p style={{ textAlign: 'center' }}>
      {players.map((p) => `${p.name}: ${score.wins[p.id] ?? 0}`).join(' · ')}
      {score.draws > 0 && ` · ${t('score.draws')}: ${score.draws}`}
    </p>
  );
}
