// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BackLink } from '../components/BackLink';
import { noteScreen } from '../lib/nav';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); });

describe('BackLink', () => {
  it('keeps the fallback as its link', () => {
    render(<BackLink fallback="/profile">Back</BackLink>);
    expect(screen.getByText('Back').getAttribute('href')).toBe('/profile');
  });
  it('goes back in history when the person came from another screen of the app', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(3);
    noteScreen(); noteScreen();
    render(<BackLink fallback="/">Back</BackLink>);
    fireEvent.click(screen.getByText('Back'));
    expect(back).toHaveBeenCalled();
  });
  it('follows the fallback when this was the first screen', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    noteScreen();
    render(<BackLink fallback="/">Back</BackLink>);
    fireEvent.click(screen.getByText('Back'));
    expect(back).not.toHaveBeenCalled();
  });
});
