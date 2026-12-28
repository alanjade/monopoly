// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ErrorScreen } from '@/components/ErrorScreen';

afterEach(cleanup);

it('shows the real error and can try again', () => {
  const reset = vi.fn();
  render(<ErrorScreen error={new TypeError('x is not a function')} reset={reset} />);
  expect(screen.getByText(/TypeError: x is not a function/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(reset).toHaveBeenCalled();
});
