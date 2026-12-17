// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicLobby } from '@lagos/engine';
import { LobbyScreen } from '@/components/screens/Online';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));
afterEach(cleanup);

const lobby = { code: 'ABCD', game: 'draughts', max: 2, started: false, draughts: 'classic', draughtsRules: { backward: false, majority: false }, members: [{ id: 1, name: 'Tunde', color: '#E4572E', host: true, ready: true, connected: true }] } as unknown as PublicLobby;
const show = (l: PublicLobby, onRules = vi.fn()) => {
  render(<LobbyScreen lobby={l} me={1} reconnecting={false} problem={null} onReady={() => {}} onStart={() => {}} onDraughtsRules={onRules} onLeave={() => {}} />);
  return onRules;
};

describe('Draughts local rules in the lobby', () => {
  it('lets the host switch a rule on', () => {
    const onRules = show(lobby);
    fireEvent.click(screen.getByRole('button', { name: 'Men capture backwards' }));
    expect(onRules).toHaveBeenCalledWith({ backward: true, majority: false });
  });

  it('hides the switches in a preset mode', () => {
    show({ ...lobby, draughts: 'russian' });
    expect(screen.queryByRole('button', { name: 'Take the most pieces' })).toBeNull();
  });
});
