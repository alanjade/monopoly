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

/** A small house in a 7.5 x 8 box: lit front, shaded side, red roof. The inner group drops in when first built. */
function House({ x, y }: { x: number; y: number }) {
  return (
    <g data-building="house" transform={`translate(${x} ${y})`}>
      <g className="build" stroke="#14201A" strokeWidth={0.5} strokeLinejoin="round">
        <path d="M0.5 3.5H5V8H0.5Z" fill="#FFF7E6" />
        <path d="M5 3.5L7 2.5V6.8L5 8Z" fill="#C9B892" />
        <path d="M0 3.8L2.7 0.5L5.3 3.8Z" fill="#E4573D" />
        <path d="M2.7 0.5L4.9 0L7.4 2.6L5.3 3.8Z" fill="#A9341F" />
        <path d="M2 8V5.6H3.5V8" fill="#14201A" />
      </g>
    </g>
  );
}

/** A hotel: a tower on vertical bands, a wide block on horizontal ones. */
function Hotel({ x, y, tall }: { x: number; y: number; tall: boolean }) {
  const w = tall ? 7 : 15; const h = tall ? 15 : 9;
  const cols = tall ? 2 : 4; const rows = tall ? 4 : 2;
  return (
    <g data-building="hotel" transform={`translate(${x} ${y})`}>
      <g className="build" stroke="#14201A" strokeWidth={0.5} strokeLinejoin="round">
        <path d={`M0 2H${w}V${h}H0Z`} fill="#D9342B" />
        <path d={`M${w} 2L${w + 2} 0.5V${h - 1.5}L${w} ${h}Z`} fill="#8F1F18" />
        <path d={`M0 2L2 0.5H${w + 2}L${w} 2Z`} fill="#F28C28" />
        {Array.from({ length: cols * rows }, (_, k) => (
          <rect key={k} x={1.2 + (k % cols) * ((w - 2.4) / cols)} y={3.3 + Math.floor(k / cols) * ((h - 4) / rows)} width={1.6} height={1.6} fill="#F2C230" stroke="none" />
        ))}
      </g>
    </g>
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

/** Pictures for the jail, free parking and go to jail corners, drawn in a 24x20 box above the label. */
function CornerArt({ at, x, y }: { at: number; x: number; y: number }) {
  const left = x + CELL / 2 - 12;
  return (
    <g transform={`translate(${left} ${y + 4})`} aria-hidden="true" stroke="#14201A" strokeWidth={1} strokeLinejoin="round">
      {at === 10 && <><rect x={2} width={20} height={20} rx={2} fill="#F28C28" /><path d="M7 1v18M12 1v18M17 1v18" strokeWidth={1.8} /></>}
      {at === 20 && <><path d="M3 13V9l3-6h12l3 6v4z" fill="#D9342B" /><path d="M7 5h10l2 4H5z" fill="#BFE3F2" /><circle cx={7} cy={14} r={2.5} fill="#14201A" /><circle cx={17} cy={14} r={2.5} fill="#14201A" /></>}
      {at === 30 && <><path d="M4 7q8-9 16 0l-2 3H6z" fill="#1F6F78" /><circle cx={12} cy={13} r={5} fill="#E8B890" /><circle cx={12} cy={5} r={1.8} fill="#FFC24A" /></>}
    </g>
  );
}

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
              <rect x={px} y={py} width={CELL} height={CELL} fill={corner ? '#E3EBDD' : '#E7F0E1'} stroke="#14201A55" strokeWidth={0.8} />
              {band && <rect x={bx} y={by} width={vertical ? BAND : CELL} height={vertical ? CELL : BAND} fill={band} />}
              {band && patterns && <rect x={bx} y={by} width={vertical ? BAND : CELL} height={vertical ? CELL : BAND} fill={`url(#grp-${sq.group})`} opacity={0.55} />}
              <text x={cx} y={sq.i === 10 || sq.i === 20 || sq.i === 30 ? py + CELL - 8 : cy} textAnchor="middle" dominantBaseline="central" fontSize={sq.kind === 'prop' ? 9.5 : 8.5} fontWeight={700} fill="#14201A" style={{ fontFamily: 'var(--display)' }}>{squareLabel(sq)}</text>
              {(sq.i === 10 || sq.i === 20 || sq.i === 30) && <CornerArt at={sq.i} x={px} y={py} />}
              {h && band && h.houses > 0 && h.houses < 5 && Array.from({ length: h.houses }, (_, k) => (
                <House key={k} x={vertical ? bx + 0.8 : px + 4 + k * 8.5} y={vertical ? py + 3 + k * 8.5 : by + 0.5} />
              ))}
              {h && band && h.houses === 5 && <Hotel x={vertical ? bx : px + 12} y={vertical ? py + 11 : by - 1} tall={vertical} />}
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
          <div className="deck goslow" aria-hidden="true"><span>{t('ev.goslow').replace(' ', '\n')}</span></div>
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
