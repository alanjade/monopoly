// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Slide } from '@/components/Slide';

let frames: ((t: number) => void)[] = [];
let clock = 0;
beforeEach(() => {
  frames = []; clock = 0;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const board = (x: number, y: number, ms = 300) => <svg><Slide x={x} y={y} ms={ms} data-p="1" /></svg>;
const at = (c: HTMLElement) => c.querySelector('[data-p]')!.getAttribute('transform');
const run = (to: number) => { clock = to; const f = frames; frames = []; f.forEach((fn) => fn(to)); };

describe('Slide', () => {
  it('starts where it is told, with no animation', () => {
    const { container } = render(board(2.5, 3.5));
    expect(at(container)).toBe('translate(2.5 3.5)');
    expect(frames).toHaveLength(0);
  });

  it('glides to a new square a frame at a time, with an SVG attribute and no CSS transition', () => {
    const { container, rerender } = render(board(0, 0));
    rerender(board(4, 0));
    run(150);
    const mid = Number(at(container)!.match(/translate\(([\d.]+) /)![1]);
    expect(mid).toBeGreaterThan(0); expect(mid).toBeLessThan(4);
    run(300);
    expect(at(container)).toBe('translate(4 0)');
    expect(frames).toHaveLength(0);
    expect((container.querySelector('[data-p]') as SVGGElement).style.transition).toBe('');
  });

  it('is not snapped to its destination by an unrelated re-render mid-glide', () => {
    const { container, rerender } = render(board(0, 0));
    rerender(board(4, 0)); run(100);
    const before = at(container);
    rerender(board(4, 0)); // same target: nothing to do
    expect(at(container)).toBe(before);
  });

  it('jumps when the player turned motion off', () => {
    document.documentElement.dataset.reduceMotion = 'on';
    const { container, rerender } = render(board(0, 0));
    rerender(board(4, 2));
    expect(at(container)).toBe('translate(4 2)');
    delete document.documentElement.dataset.reduceMotion;
  });
});
