// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import GamePicker from '@/components/GamePicker';
import HomeScreen from '@/components/screens/Home';

afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear(); window.sessionStorage.clear(); });

describe('game picker', () => {
  it('lists Whot! first, then the other games', () => {
    render(<GamePicker />);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs.indexOf('/whot')).toBe(0);
    expect(hrefs.indexOf('/whot')).toBeLessThan(hrefs.indexOf('/tycoon'));
  });

  it('links to each game', () => {
    render(<GamePicker />);
    expect(screen.getByRole('link', { name: /Lagos Tycoon/ }).getAttribute('href')).toBe('/tycoon');
    expect(screen.getByRole('link', { name: /Ludo/ }).getAttribute('href')).toBe('/ludo');
    expect(screen.getByRole('link', { name: /Whot!/ }).getAttribute('href')).toBe('/whot');
    expect(screen.queryByText('Game saved')).toBeNull();
  });

  it('keeps Ludo out of the Lagos Tycoon menu, which links back to the picker', () => {
    window.sessionStorage.setItem('lagos-tycoon:splash-seen', '1');
    render(<HomeScreen />);
    expect(screen.queryByText(/Ludo/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/');
  });
});

describe('the front page footer', () => {
  it('has Profile and Settings for every game', () => {
    render(<GamePicker />);
    expect(screen.getByRole('link', { name: 'Profile' }).getAttribute('href')).toBe('/profile');
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/settings');
  });
});
