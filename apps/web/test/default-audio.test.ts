// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings } from '@/lib/settings';

describe('audio defaults', () => {
  beforeEach(() => window.localStorage.clear());

  it('sound and music are on for a new player', () => {
    expect(DEFAULT_SETTINGS.sound).toBe(true);
    expect(DEFAULT_SETTINGS.music).toBe(true);
    expect(loadSettings().sound).toBe(true);
    expect(loadSettings().music).toBe(true);
  });

  it('a player who turned them off keeps them off', () => {
    window.localStorage.setItem('lagos-tycoon:settings:v1', JSON.stringify({ sound: false, music: false }));
    expect(loadSettings().sound).toBe(false);
    expect(loadSettings().music).toBe(false);
  });
});
