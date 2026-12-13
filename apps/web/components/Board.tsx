import { BOARD } from '@lagos/engine';
import type { GameState, Square } from '@lagos/engine';
import { TokenShape } from './TokenIcon';
import { CELL, GROUP_COLOR, SIZE, cellOf, sideOf } from '@/lib/geo';
import { naira } from '@/lib/geo';
import { useT } from '@/lib/use-t';
import { levelText } from '@/lib/property';
import type { T } from '@/lib/i18n';
import type { Step } from '@/lib/walk';

const OFFSETS: [number, number][] = [[-9, -5], [9, -5], [-9, 9], [9, 9], [0, 2], [0, -10]];
const BAND = 9;

/** A highlighted square: leaving you, coming to you, or simply the one being talked about. */
export type Mark = 'give' | 'get' | 'focus';
const MARK_COLOR: Record<Mark, string> = { give: '#D9342B', get: '#0B6B3A', focus: '#F28C28' };

/** One mark per colour group, drawn over the colour so groups can be told apart without it. */
const GROUP_ORDER = Object.keys(GROUP_COLOR);
function Patterns() {
  const ink = '#14201A';
  return (
    <defs>
      {GROUP_ORDER.map((g, k) => (
        <pattern key={g} id={`grp-${g}`} width={6} height={6} patternUnits="userSpaceOnUse">
          {k === 0 && <path d="M0 6L6 0" stroke={ink} strokeWidth={1.4} />}
          {k === 1 && <path d="M0 0L6 6" stroke={ink} strokeWidth={1.4} />}
          {k === 2 && <circle cx={3} cy={3} r={1.3} fill={ink} />}
          {k === 3 && <path d="M0 3H6" stroke={ink} strokeWidth={1.4} />}
          {k === 4 && <path d="M3 0V6" stroke={ink} strokeWidth={1.4} />}
          {k === 5 && <path d="M0 0L6 6M0 6L6 0" stroke={ink} strokeWidth={1} />}
          {k === 6 && <path d="M0 0H6M0 3H6" stroke={ink} strokeWidth={0.9} />}
          {k === 7 && <rect x={1.5} y={1.5} width={3} height={3} fill={ink} />}
        </pattern>
      ))}
    </defs>
  );
}

export function squareLabel(sq: Square): string {
  switch (sq.kind) {
    case 'go': return 'GO';
    case 'jail': return 'JAIL';
    case 'park': return 'FREE';
    case 'gotojail': return '→JAIL';
    case 'tax': return 'TAX';
    case 'card': return sq.deck === 'owambe' ? 'OWA' : 'SLOW';
    case 'utility': return sq.name.toUpperCase().slice(0, 5);
    default: return sq.name.toUpperCase().slice(0, 3);
  }
}

function tileTitle(sq: Square, t: T): string {
  if (sq.price) return `${sq.name}, ${naira(sq.price)}`;
  if (sq.amount) return t('board.pay', { name: sq.name, amount: naira(sq.amount) });
  return sq.name;
}

/** A card face-up on the board: where it came from, and what it says. */
export interface DrawnCard { deck: 'owambe' | 'goslow'; keep: boolean; label: string; title: string; text: string }

export function Board({ state, colors, active, patterns = false, detailed = false, positions, moves, marks, decks = false, drawn, children }: { state: GameState; colors: string[]; active: number; patterns?: boolean; detailed?: boolean; /** Draw the two card stacks, as on the printed board. */ decks?: boolean; /** The card that was just turned over. */ drawn?: DrawnCard; /** Where to draw each token while it walks; defaults to the game's squares. */ positions?: number[]; moves?: (Step | null)[]; marks?: Record<number, Mark>; children?: React.ReactNode }) {
  const t = useT();
  const summary = state.players.filter((p) => !p.bankrupt).map((p) => {
    const base = t('board.on', { name: p.name, square: BOARD[p.pos]!.name });
    if (!detailed) return base;
    // With Screen reader hints on, also say who owns what and how much cash each player has.
    const owned = Object.entries(state.holdings).filter(([, h]) => h.owner === state.players.indexOf(p))
      .map(([i, h]) => {
        const square = BOARD[Number(i)]!.name;
        return h.mortgaged ? t('board.itemMortgaged', { square }) : h.houses ? t('board.itemLevel', { square, level: levelText(h.houses, t).toLowerCase() }) : square;
      });
    return `${base}, ${t('board.cash', { amount: naira(p.cash) })}, ${owned.length ? t('board.owns', { list: owned.join('; ') }) : t('board.ownsNothing')}`;
  }).join('. ');

  return (
    <div className="board-wrap">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={t('board.aria', { summary })}>
        {patterns && <Patterns />}
        <rect width={SIZE} height={SIZE} rx={8} fill="#F6F1E4" />
        <rect x={CELL} y={CELL} width={SIZE - 2 * CELL} height={SIZE - 2 * CELL} fill="#E3EBDD" />
        {BOARD.map((sq) => {
          const { x, y } = cellOf(sq.i); const px = x * CELL; const py = y * CELL;
          const side = sideOf(sq.i); const corner = sq.i % 10 === 0;
          const h = state.holdings[sq.i];
          const band = sq.group ? GROUP_COLOR[sq.group] : undefined;
          const vertical = side === 'left' || side === 'right';
          const bx = side === 'right' ? px : side === 'left' ? px + CELL - BAND : px;
          const by = side === 'bottom' ? py : side === 'top' ? py + CELL - BAND : py;
          let cx = px + CELL / 2; let cy = py + CELL / 2;
          if (band) { if (side === 'bottom') cy += BAND / 2; if (side === 'top') cy -= BAND / 2; if (side === 'left') cx -= BAND / 2; if (side === 'right') cx += BAND / 2; }
          const ownerX = side === 'right' ? px + 34 : px + 6;
          const ownerY = side === 'top' ? py + 6 : py + 34;
          return (
            <g key={sq.i}>
              <title>{tileTitle(sq, t)}</title>
              <rect x={px} y={py} width={CELL} height={CELL} fill={corner ? '#E3EBDD' : '#F6F1E4'} stroke="#14201A55" strokeWidth={0.8} />
              {band && <rect x={bx} y={by} width={vertical ? BAND : CELL} height={vertical ? CELL : BAND} fill={band} />}
              {band && patterns && <rect x={bx} y={by} width={vertical ? BAND : CELL} height={vertical ? CELL : BAND} fill={`url(#grp-${sq.group})`} opacity={0.55} />}
              <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={sq.kind === 'prop' ? 9.5 : 8.5} fontWeight={700} fill="#14201A" style={{ fontFamily: 'var(--display)' }}>{squareLabel(sq)}</text>
              {h && band && h.houses > 0 && h.houses < 5 && Array.from({ length: h.houses }, (_, k) => (
                <rect key={k} x={vertical ? bx + 2 : px + 4 + k * 8} y={vertical ? py + 4 + k * 8 : by + 2} width={5} height={5} fill="#fff" stroke="#14201A" strokeWidth={0.6} />
              ))}
              {h && band && h.houses === 5 && <rect x={vertical ? bx + 1 : px + 12} y={vertical ? py + 12 : by + 1} width={vertical ? 7 : 16} height={vertical ? 16 : 7} fill="#D9342B" stroke="#fff" strokeWidth={0.8} />}
              {h && <circle cx={ownerX} cy={ownerY} r={4.5} fill={colors[h.owner] ?? '#14201A'} stroke="#fff" strokeWidth={1.5} />}
              {h?.mortgaged && <rect x={px} y={py} width={CELL} height={CELL} fill="#14201A" opacity={0.4} />}
            </g>
          );
        })}
        {Object.entries(marks ?? {}).map(([i, mark]) => {
          const { x, y } = cellOf(Number(i));
          return <rect key={`mark-${i}`} className="sq-mark" data-mark={mark} x={x * CELL + 2} y={y * CELL + 2} width={CELL - 4} height={CELL - 4} rx={4} fill={MARK_COLOR[mark]} fillOpacity={0.28} stroke={MARK_COLOR[mark]} strokeWidth={4} />;
        })}
        {state.players.map((p, n) => {
          if (p.bankrupt) return null;
          const at = positions?.[n] ?? p.pos; const move = moves?.[n];
          const { x, y } = cellOf(at); const [dx, dy] = OFFSETS[n % OFFSETS.length]!;
          return (
            <g key={p.id} className={`token${move ? ` ${move.kind}` : ''}`} style={{ transform: `translate(${x * CELL + CELL / 2 + dx}px, ${y * CELL + CELL / 2 + dy}px)`, transitionDuration: move ? `${move.dur}ms` : undefined }}>
              {/* A new key on every tile restarts the hop. */}
              <g key={at} className="body" style={{ animationDuration: move ? `${move.dur}ms` : undefined }}>
                {n === active && <circle r={11.5} fill="none" stroke="#F28C28" strokeWidth={2.5} />}
                <TokenShape seat={n} color={colors[n] ?? '#14201A'} />
              </g>
            </g>
          );
        })}
      </svg>
      <div className="board-center">
        <div className="mark">Lagos Tycoon</div>
        {children}
      </div>
      {decks && (
        <>
          <div className="deck owambe" aria-hidden="true"><span>{t('ev.owambe')}</span></div>
          <div className="deck goslow" aria-hidden="true"><span>{t('ev.goslow')}</span></div>
        </>
      )}
      {drawn && (
        <div className={`drawn ${drawn.keep ? 'keep' : drawn.deck}`} role="status">
          <small>{drawn.label}</small>
          <b>{drawn.title}</b>
          <span>{drawn.text}</span>
        </div>
      )}
    </div>
  );
}
