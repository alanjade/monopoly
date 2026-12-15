// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); window.localStorage.clear(); });

it('the Rules button in a game opens this mode’s rules, and Close hides them', () => {
  render(<LudoGame />);
  fireEvent.click(screen.getByRole('button', { name: /Start game/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Rules' }));
  const dialog = screen.getByRole('dialog', { name: 'How this mode works' });
  expect(dialog.textContent).toContain('Two dice are rolled');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
