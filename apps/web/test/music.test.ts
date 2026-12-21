import { describe, expect, it } from 'vitest';
import { BARS, STEPS_PER_BAR, hitsAt } from '@/lib/music';

describe('music loop', () => {
  it('has a beat and a bass note in every bar, and only sensible pitches', () => {
    for (let bar = 0; bar < BARS; bar++) {
      const hits = Array.from({ length: STEPS_PER_BAR }, (_, s) => hitsAt(bar * STEPS_PER_BAR + s)).flat();
      expect(hits.some((h) => h.kind === 'kick')).toBe(true);
      expect(hits.some((h) => h.kind === 'bass')).toBe(true);
      for (const h of hits) if (h.f !== undefined) expect(h.f).toBeGreaterThan(80), expect(h.f).toBeLessThan(1000);
    }
  });
  it('repeats after four bars', () => {
    expect(hitsAt(3)).toEqual(hitsAt(3 + STEPS_PER_BAR * BARS));
  });
});
