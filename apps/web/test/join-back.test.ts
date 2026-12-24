import { describe, expect, it } from 'vitest';
import { joinBack, joinPath } from '../lib/paths';

describe('Back from the join screen', () => {
  it('returns to the online screen with the same game', () => {
    expect(joinPath('ludo')).toBe('/join?game=ludo');
    expect(joinBack('ludo')).toBe('/online#ludo');
    expect(joinBack('monopoly')).toBe('/online');
    expect(joinBack(null)).toBe('/online');
  });
  it('returns to the home or Wi-Fi host screen it came from', () => {
    expect(joinBack('monopoly', 'home')).toBe('/tycoon');
    expect(joinBack('whot', 'host')).toBe('/host?game=whot');
    expect(joinBack('monopoly', 'host')).toBe('/host');
  });
});
