// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';
import { loadName, saveName } from '@/lib/profile';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); window.localStorage.clear(); });

const first = () => screen.getByLabelText('Name of player 1') as HTMLInputElement;
const start = () => fireEvent.click(screen.getByRole('button', { name: 'Start game' }));

describe('your name in Ludo', () => {
  it('starts with the name saved on this phone', () => {
    saveName('La Jade');
    render(<LudoGame />);
    expect(first().value).toBe('La Jade');
  });

  it('remembers a name typed at setup', () => {
    render(<LudoGame />);
    expect(first().value).toBe('');
    fireEvent.change(first(), { target: { value: 'Ada' } });
    start();
    expect(loadName()).toBe('Ada');
    expect(screen.getByRole('button', { name: 'Change Ada' })).toBeTruthy();
  });

  it('never saves "You" as a name, and cannot be renamed once the game has started', () => {
    render(<LudoGame />);
    start();
    expect(loadName()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Change You' }));
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
