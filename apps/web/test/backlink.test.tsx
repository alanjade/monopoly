// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BackLink } from '../components/BackLink';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('BackLink', () => {
  it('is a plain link to the page that leads to the screen', () => {
    render(<BackLink fallback="/online">Back</BackLink>);
    expect(screen.getByText('Back').getAttribute('href')).toBe('/online');
  });
  it('never goes back in the browser history, which could land in a room that was left', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(5);
    render(<BackLink fallback="/online">Back</BackLink>);
    fireEvent.click(screen.getByText('Back'));
    expect(back).not.toHaveBeenCalled();
  });
});
