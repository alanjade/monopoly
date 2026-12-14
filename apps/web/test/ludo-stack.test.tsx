// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '@lagos/engine';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import LudoGame from '@/components/LudoGame';
import { LudoBoard, stackTokens } from '@/components/LudoBoard';
import { PauseScreen } from '@/components/screens/Menu';
import Game from '@/components/Game';
import { loadLudo } from '@/lib/ludo-session';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); window.localStorage.clear(); });

const yard = [-1, -1, -1, -1];
const KEY = 'lagos-tycoon:ludo';

describe('stacked pieces on the Ludo board', () => {
  it('draws pieces of one colour on one cell as a single token with a count', () => {
    const tokens = stackTokens([[10, 10, -1, -1], yard, yard, yard], [0, 1, 2, 3]);
    const onCell = tokens.filter((t) => t.seat === 0 && t.pieces.length > 1);
    expect(onCell).toHaveLength(1);
    expect(onCell[0]!.pieces).toEqual([0, 1]);
    expect(tokens.filter((t) => t.seat === 0)).toHaveLength(3); // the pair and two pieces still in the yard
  });

  it('keeps yard pieces apart, and fans different colours that share a cell', () => {
    // Green 10 steps on and red 36 steps on are on the same track cell.
    const tokens = stackTokens([[10, -1, -1, -1], yard, [36, -1, -1, -1], yard], [0, 1, 2, 3]);
    const here = tokens.filter((t) => t.key === tokens.find((x) => x.seat === 0 && x.pieces[0] === 0)!.key);
    expect(here.map((t) => t.seat).sort()).toEqual([0, 2]);
    expect(new Set(here.map((t) => t.slot.join())).size).toBe(2);
    expect(here.every((t) => t.radius < 0.36)).toBe(true);
  });

  it('a pair taps as one piece, and the token says how many', () => {
    const onPick = vi.fn();
    render(<LudoBoard pieces={[[10, 10, -1, -1], yard, yard, yard]} seats={[0, 1, 2, 3]} movable={[{ seat: 0, piece: 0 }, { seat: 0, piece: 1 }]} onPick={onPick} label="board" />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.getAttribute('aria-label')).toBe('green pieces 1 and 2');
    expect(within(buttons[0] as unknown as HTMLElement).getByText('2')).toBeTruthy();
    fireEvent.click(buttons[0]!);
    expect(onPick).toHaveBeenCalledWith({ seat: 0, piece: 0 });
  });

  it('a movable piece is on top of the others and gets a roomier target; the ones that cannot move let taps through', () => {
    // Gold has two pieces on the cell and green has one: only green can move.
    const { container } = render(<LudoBoard pieces={[[10, -1, -1, -1], [49, 49, -1, -1], yard, yard]} seats={[0, 1, 2, 3]} movable={[{ seat: 0, piece: 0 }]} label="board" />);
    const pieces = [...container.querySelectorAll('.lg-piece')].filter((g) => !g.getAttribute('aria-label')?.includes('x'));
    const last = pieces[pieces.length - 1]!;
    expect(last.getAttribute('aria-label')).toBe('green piece 1');
    expect(Number(last.querySelector('.lg-hit')!.getAttribute('r'))).toBeGreaterThanOrEqual(0.5);
    const gold = [...container.querySelectorAll('.lg-piece:not(.can)')].filter((g) => g.getAttribute('pointer-events') === 'none');
    expect(gold.length).toBeGreaterThanOrEqual(2);
  });

  it('with two movable pieces on one cell a tap asks which; the keyboard picks the focused one', () => {
    const onPick = vi.fn(); const onChoose = vi.fn();
    render(<LudoBoard pieces={[[10, -1, -1, -1], yard, [36, -1, -1, -1], yard]} seats={[0, 1, 2, 3]} movable={[{ seat: 0, piece: 0 }, { seat: 2, piece: 0 }]} onPick={onPick} onChoose={onChoose} label="board" />);
    const [first] = screen.getAllByRole('button');
    fireEvent.click(first!);
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose.mock.calls[0]![0]).toEqual(expect.arrayContaining([{ seat: 0, piece: 0 }, { seat: 2, piece: 0 }]));
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.keyDown(first!, { key: 'Enter' });
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('one movable piece among others on a cell moves at once, with no question', () => {
    const onPick = vi.fn(); const onChoose = vi.fn();
    render(<LudoBoard pieces={[[10, -1, -1, -1], [49, 49, -1, -1], yard, yard]} seats={[0, 1, 2, 3]} movable={[{ seat: 0, piece: 0 }]} onPick={onPick} onChoose={onChoose} label="board" />);
    fireEvent.click(screen.getByRole('button', { name: 'green piece 1' }));
    expect(onPick).toHaveBeenCalledWith({ seat: 0, piece: 0 });
    expect(onChoose).not.toHaveBeenCalled();
  });
});

describe('choosing between stacked pieces in a game', () => {
  const twoColours = (over: object = {}) => window.localStorage.setItem(KEY, JSON.stringify({
    g: { pieces: [[10, -1, -1, -1], yard, [36, -1, -1, -1], yard], seats: [0, 1, 2, 3], hands: [[0, 2], [1, 3]], turn: 0, dice: [3, 4], left: [3, 4], bonus: false, doubles: 0, winner: null, rng: 1, event: { kind: 'none', seat: 0 } },
    cfg: ['You', 'Bisi', 'Emeka', 'Zainab'].map((name, i) => ({ name, bot: i === 1 })), level: 'balanced', savedAt: 1, ...over,
  }));

  it('opens big buttons for each piece on the cell, with how far each has to go', () => {
    twoColours();
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!);
    const dialog = screen.getByRole('dialog', { name: 'Which piece?' });
    expect(within(dialog).getByText(/46 to go/)).toBeTruthy();   // green: 10 of 56 done
    expect(within(dialog).getByText(/20 to go/)).toBeTruthy();   // red: 36 of 56 done
    fireEvent.click(within(dialog).getByRole('button', { name: /red/ }));
    expect(screen.queryByRole('dialog', { name: 'Which piece?' })).toBeNull();
    expect(loadLudo()!.g.pieces[2]![0]).toBe(39);                // red moved by the 3
    expect(loadLudo()!.g.pieces[0]![0]).toBe(10);                // green stayed
  });

  it('Cancel leaves everything as it was', () => {
    twoColours();
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Which piece?' })).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(loadLudo()!.g.pieces[2]![0]).toBe(36);
    expect(loadLudo()!.g.left).toEqual([3, 4]);
  });
});

describe('changing a player during a Ludo game', () => {
  const start = () => { render(<LudoGame />); fireEvent.click(screen.getByRole('button', { name: 'Start game' })); };
  const levelButton = (name: string) => within(screen.getByRole('group', { name: 'Bot level' })).getByRole('button', { name });

  it('tapping a player changes that bot only, and the choice is saved', () => {
    start();
    expect(levelButton('Balanced').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Change Bisi' }));
    const sheet = screen.getByRole('dialog', { name: 'Change Bisi' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Bot: Cautious' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(loadLudo()!.cfg[1]).toMatchObject({ bot: true, level: 'cautious' });
    expect(loadLudo()!.cfg[2]!.level).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Change Bisi' }).textContent).toContain('Cautious');
    // The three bots are no longer all at one level, so none of the shared buttons claims to be on.
    for (const l of ['Cautious', 'Balanced', 'Aggressive']) expect(levelButton(l).getAttribute('aria-pressed')).toBe('false');
  });

  it('the shared buttons put every bot on one level again', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Change Bisi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bot: Cautious' }));
    fireEvent.click(levelButton('Aggressive'));
    expect(levelButton('Aggressive').getAttribute('aria-pressed')).toBe('true');
    expect(loadLudo()!.cfg.every((c) => c.level === undefined)).toBe(true);
    expect(loadLudo()!.level).toBe('aggressive');
    for (const n of ['Bisi', 'Emeka', 'Zainab']) expect(screen.getByRole('button', { name: `Change ${n}` }).textContent).toContain('Aggressive');
  });

  it('a bot can be handed to a person and back, and a bot level survives Continue', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Change Bisi' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Person' }));
    expect(loadLudo()!.cfg[1]).toMatchObject({ bot: false });
    expect(screen.getByRole('button', { name: 'Change Bisi' }).textContent).not.toMatch(/Balanced|Cautious|Aggressive/);
    fireEvent.click(screen.getByRole('button', { name: 'Change Emeka' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bot: Aggressive' }));
    cleanup();
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    expect(screen.getByRole('button', { name: 'Change Emeka' }).textContent).toContain('Aggressive');
    expect(screen.getByRole('button', { name: 'Change Bisi' }).textContent).not.toMatch(/Aggressive|Balanced|Cautious/);
  });

  it('Back closes the sheet without changing anything', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Change Zainab' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Back' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(loadLudo()!.cfg[3]).toMatchObject({ bot: true });
    expect(loadLudo()!.cfg[3]!.level).toBeUndefined();
  });
});

describe('bot level in the Lagos Tycoon pause menu', () => {
  it('lists each bot with its level and reports a change', () => {
    const s = createGame(['Tunde', 'Bisi', 'Amaka'], 3);
    const onBotLevel = vi.fn();
    render(<PauseScreen state={s} seat={0} canManage={false} onResume={() => {}} onLog={() => {}} onDeck={() => {}} onManage={() => {}} onLeave={() => {}}
      bots={[{ seat: 1, level: 'balanced' }, { seat: 2, level: 'cautious' }]} onBotLevel={onBotLevel} />);
    const bisi = screen.getByRole('group', { name: 'Bot level: Bisi' });
    expect(within(bisi).getByRole('button', { name: 'Balanced' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(screen.getByRole('group', { name: 'Bot level: Amaka' })).getByRole('button', { name: 'Cautious' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(bisi).getByRole('button', { name: 'Aggressive' }));
    expect(onBotLevel).toHaveBeenCalledWith(1, 'aggressive');
  });

  it('shows nothing when there are no bots', () => {
    render(<PauseScreen state={createGame(['Tunde', 'Bisi'], 3)} seat={0} canManage={false} onResume={() => {}} onLog={() => {}} onDeck={() => {}} onManage={() => {}} onLeave={() => {}} bots={[]} onBotLevel={() => {}} />);
    expect(screen.queryByRole('group', { name: /Bot level/ })).toBeNull();
  });

  it('in a game on this phone, the change is kept for the bot and saved', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    const SESSION = 'lagos-tycoon:session:v1';
    window.localStorage.setItem(SESSION, JSON.stringify({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: 'balanced' }], state: createGame(['Tunde', 'Bisi'], 11) }));
    render(<Game />);
    fireEvent.click(screen.getByText('Menu'));
    fireEvent.click(within(screen.getByRole('group', { name: 'Bot level: Bisi' })).getByRole('button', { name: 'Aggressive' }));
    expect(JSON.parse(window.localStorage.getItem(SESSION)!).seats[1].bot).toBe('aggressive');
    expect(within(screen.getByRole('group', { name: 'Bot level: Bisi' })).getByRole('button', { name: 'Aggressive' }).getAttribute('aria-pressed')).toBe('true');
  });
});
