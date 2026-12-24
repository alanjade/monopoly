// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOARD, createGame, groupMembers } from '@lagos/engine';
import type { Action } from '@lagos/engine';
import { BuildScreen, PortfolioScreen } from '@/components/screens/Property';

afterEach(cleanup);

/** Seat 0 owns every street of a three-street set, all still at the same level. */
function setup() {
  const s = createGame(['Tunde', 'Amaka'], 3);
  const group = BOARD.find((q) => q.kind === 'prop' && groupMembers(q.group!).length === 3)!.group!;
  const members = groupMembers(group);
  for (const i of members) s.holdings[i] = { owner: 0, houses: 0, mortgaged: false };
  s.players[0]!.cash = 5000;
  return { s, group, members };
}

describe('Build opens on the street that was clicked', () => {
  it('the Portfolio list reports the clicked street along with its set', () => {
    const { s, group, members } = setup();
    const onBuild = vi.fn();
    render(<PortfolioScreen state={s} seat={0} send={() => {}} toast={null} onDeed={() => {}} onBuild={onBuild} onTrade={() => {}} onBack={() => {}} />);
    const last = members[2]!;
    fireEvent.click(screen.getAllByRole('button', { name: /build/i }).find((b) => b.getAttribute('aria-label')?.includes(BOARD[last]!.name))!);
    expect(onBuild).toHaveBeenCalledWith(group, last);
  });

  it('the build screen preselects that street instead of the first in the set', () => {
    const { s, group, members } = setup();
    const sent: Action[] = [];
    const last = members[2]!;
    render(<BuildScreen state={s} seat={0} send={(a) => sent.push(a)} toast={null} group={group} square={last} onBack={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: `Build on ${BOARD[last]!.name}` }));
    expect(sent).toEqual([{ type: 'BUILD', square: last }]);
  });

  it('without a clicked street it still starts on the first one', () => {
    const { s, group, members } = setup();
    render(<BuildScreen state={s} seat={0} send={() => {}} toast={null} group={group} onBack={() => {}} />);
    expect(screen.getByRole('button', { name: `Build on ${BOARD[members[0]!]!.name}` })).toBeTruthy();
  });
});
