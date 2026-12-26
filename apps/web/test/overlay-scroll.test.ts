import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const rule = (sel: string) => css.split('\n').find((l) => l.startsWith(`${sel} {`)) ?? '';

describe('full-screen dialogs (rules, pause, results)', () => {
  it('scroll when their content is taller than the screen, and the top stays reachable', () => {
    const overlay = rule('.overlay');
    expect(overlay).toContain('overflow-y: auto');
    expect(overlay).toContain('align-items: flex-start'); // centring with align-items would cut the top off
    expect(rule('.overlay > *')).toContain('margin-top: auto');
  });
});
