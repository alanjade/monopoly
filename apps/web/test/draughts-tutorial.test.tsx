// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DraughtsTutorial } from '@/components/DraughtsTutorial';

afterEach(cleanup);

it('walks through every step and closes', () => {
  const onDone = vi.fn();
  const { container } = render(<DraughtsTutorial onDone={onDone} />);
  const next = () => fireEvent.click(screen.getByRole('button', { name: /^(Next|Close)/ }));
  next();
  for (let lesson = 0; lesson < 4; lesson++) {
    fireEvent.click(screen.getByRole('button', { name: /man on/ }));
    // Keep taking targets until the turn is over (the double jump takes two).
    for (let t = container.querySelector('.dr-target'); t; t = container.querySelector('.dr-target')) fireEvent.click(t);
    next();
  }
  next();
  expect(onDone).toHaveBeenCalled();
});
