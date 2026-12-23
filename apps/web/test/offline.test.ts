import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const sw = readFileSync(join(root, 'public/sw.js'), 'utf8');

describe('offline page list', () => {
  it('names every screen, so none is missing without internet', () => {
    const app = join(root, 'app');
    const screens = (readdirSync(app, { recursive: true }) as string[])
      .filter((f) => f.endsWith('page.tsx') && !f.includes('['))
      .map((f) => '/' + relative(app, join(app, f, '..')).split(sep).join('/'))
      .sort();
    const listed = [...sw.match(/const PAGES = \[([\s\S]*?)\];/)![1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect(listed).toEqual(screens);
  });
});
