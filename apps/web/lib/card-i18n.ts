import { GO_SALARY } from '@lagos/engine';
import type { Card } from '@lagos/engine';
import { DICTS } from './i18n';
import type { Key, T, Vars } from './i18n';

/** The numbers a card's text mentions, read from the card itself so the text can never disagree with what the card does. */
function cardVars(c: Card): Vars {
  const e = c.effect;
  const v: Vars = { go: `₦${GO_SALARY}` };
  if (e.k === 'collect' || e.k === 'pay' || e.k === 'collectEach') v.n = `₦${e.n}`;
  if (e.k === 'back') v.n = e.n; // spaces, not money
  if (e.k === 'repairs') { v.house = `₦${e.house}`; v.hotel = `₦${e.hotel}`; }
  if (e.k === 'stuck') v.fee = `₦${e.fee}`;
  return v;
}

const slug = (c: Card): string => c.id.replace(':', '');
const has = (k: string): k is Key => k in DICTS.en;

/** A card's title in the player's language. A card with no translation yet shows the engine's English. */
export function cardTitle(t: T, c: Card): string {
  const k = `card.${slug(c)}.t`;
  return has(k) ? t(k) : c.title;
}

/** A card's text in the player's language, with its amounts filled in. */
export function cardText(t: T, c: Card): string {
  const k = `card.${slug(c)}.x`;
  return has(k) ? t(k, cardVars(c)) : c.text;
}
