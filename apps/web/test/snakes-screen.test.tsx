// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import SnakesGame from '@/components/SnakesGame';
import { loadSnakes } from '@/lib/snakes-session';

afterEach(() => { cleanup(); window.localStorage.clear(); });

describe('Snakes and Ladders screen', () => {
  it('starts a game, rolls, and saves it', () => {
    render(<SnakesGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Roll the die' }));
    expect(loadSnakes()!.g.last).toMatchObject({ seat: 0, from: 0 });
  });
});
