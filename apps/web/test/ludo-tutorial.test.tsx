// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

const status = () => document.querySelector('.lg-status')!.textContent;
const settle = () => act(() => { vi.advanceTimersByTime(4000); });
const next = () => { settle(); fireEvent.click(screen.getByRole('button', { name: 'Next' })); };

it('the guided practice game walks through roll, leave the house, move and capture, then returns to setup', () => {
  render(<LudoGame />);
  act(() => { vi.advanceTimersByTime(50); });
  fireEvent.click(screen.getByRole('button', { name: 'How to play' }));
  expect(status()).toContain('You are green');
  next();
  expect(status()).toContain('Tap Roll');
  fireEvent.click(screen.getByRole('button', { name: 'Roll' }));
  next();
  expect(status()).toContain('rolled a 6');
  fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!);
  next();
  fireEvent.click(screen.getByRole('button', { name: 'Roll' }));
  next();
  expect(status()).toContain('rolled a 4');
  fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!);
  next();
  expect(status()).toContain('four cells ahead');
  fireEvent.click(screen.getByRole('button', { name: 'Roll' }));
  next();
  expect(status()).toContain('captured');
  fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!);
  next();
  expect(status()).toContain('Good luck');
  settle();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('button', { name: /Start game/ })).toBeTruthy();
});
