// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLASSIC, newGame, viewFor } from '@/lib/whot';
import type { Whot } from '@/lib/whot';
import { WhotTable } from '@/components/WhotTable';
import { useT } from '@/lib/use-t';

afterEach(cleanup);

const game: Whot = {
  ...newGame(2, 1, { ...CLASSIC, lastCard: true }),
  hands: [[{ id: 100, shape: 'circle', n: 4 }, { id: 101, shape: 'star', n: 7 }], [{ id: 102, shape: 'star', n: 3 }]],
  pile: [{ id: 104, shape: 'circle', n: 3 }],
};
function Table({ onPlay }: { onPlay: (...a: unknown[]) => void }) {
  return <WhotTable v={viewFor(game, 0)} names={['You', 'Bisi']} mine onPlay={onPlay} onDraw={() => {}} t={useT()} />;
}

describe('the Last card button', () => {
  it('sends the call with the play only after it is tapped', () => {
    for (const called of [false, true]) {
      const onPlay = vi.fn();
      render(<Table onPlay={onPlay} />);
      if (called) fireEvent.click(screen.getByRole('button', { name: 'Last card!' }));
      fireEvent.click(screen.getByRole('button', { name: /4.*circle/i }));
      expect(onPlay.mock.calls[0]).toEqual(called ? [100, undefined, true] : [100]);
      cleanup();
    }
  });
});
