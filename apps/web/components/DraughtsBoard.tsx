'use client';

import { colOf, isDark, rowOf, sizeOf, squareName } from '@/lib/draughts';
import type { Draughts, Piece, Side, Step } from '@/lib/draughts';
import { Slide } from './Slide';

export const SIDE_COLOR: Record<Side, { fill: string; rim: string; inner: string }> = {
  0: { fill: '#0B6B3A', rim: '#7FD6A4', inner: '#47A46E' },
  1: { fill: '#F0B23A', rim: '#FFF1C9', inner: '#F8D78D' },
};

/**
 * The 8×8 board as one SVG. `perspective` is the side shown at the bottom. Pieces are keyed by their id, so a piece
 * that moves slides to its new square. Squares and pieces that can be tapped are buttons; the rest let taps through.
 */
export function DraughtsBoard({ g, perspective = 0, selected = null, movable = [], targets = [], onSquare, label, pieceLabel, targetLabel }: {
  g: Draughts;
  perspective?: Side;
  selected?: number | null;
  /** Squares of the pieces that can move now. */
  movable?: number[];
  /** The steps the selected piece can take. */
  targets?: Step[];
  onSquare?: (square: number) => void;
  label: string;
  pieceLabel: (p: Piece, square: number) => string;
  targetLabel: (s: Step) => string;
}) {
  const n = sizeOf(g.board);
  const at = (i: number): [number, number] => (perspective === 0 ? [colOf(i, n), rowOf(i, n)] : [n - 1 - colOf(i, n), n - 1 - rowOf(i, n)]);
  const lastSquares = new Set(g.last.flatMap((s) => [s.from, s.to]));
  const pieces = g.board.flatMap((p, i) => (p ? [{ p, i }] : [])).sort((a, b) => a.p.id - b.p.id);
  const squares = Array.from({ length: n * n }, (_, i) => i);
  return (
    <svg viewBox={`0 0 ${n} ${n}`} role="group" aria-label={label} className="dr-board" style={{ display: 'block', width: '100%', touchAction: 'manipulation' }}>
      {squares.map((i) => {
        const [x, y] = at(i);
        const dark = isDark(i, n, g.mirrored);
        const edgeFile = y === n - 1, edgeRank = x === 0;
        return (
          <g key={i} onClick={dark && onSquare ? () => onSquare(i) : undefined}>
            <rect x={x} y={y} width="1" height="1" fill={dark ? '#6B3F1D' : '#F0D9B5'} />
            {dark && lastSquares.has(i) && <rect x={x} y={y} width="1" height="1" fill={dark ? "#9D6B28" : "#F0B23A"} />}
            {dark && selected === i && <rect x={x + 0.04} y={y + 0.04} width="0.92" height="0.92" fill="none" stroke="#FFD23F" strokeWidth="0.08" />}
            {dark && edgeRank && <text x={x + 0.06} y={y + 0.24} fontSize="0.22" fill="#F0D9B5" opacity="0.7" aria-hidden="true">{n - rowOf(i, n)}</text>}
            {dark && edgeFile && <text x={x + 0.94} y={y + 0.94} fontSize="0.22" fill="#F0D9B5" opacity="0.7" textAnchor="end" aria-hidden="true">{'abcdefghijkl'[colOf(i, n)]}</text>}
          </g>
        );
      })}

      {pieces.map(({ p, i }) => {
        const [x, y] = at(i);
        const can = !!onSquare && movable.includes(i);
        const c = SIDE_COLOR[p.side];
        return (
          <Slide
            key={p.id} x={x + 0.5} y={y + 0.5} ms={300} className={`dr-piece${can ? ' can' : ''}${selected === i ? ' sel' : ''}`}
            {...(can ? {
              role: 'button', tabIndex: 0, 'aria-label': pieceLabel(p, i), 'aria-pressed': selected === i,
              onClick: () => onSquare!(i),
              onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSquare!(i); } },
            } : { 'aria-hidden': true, pointerEvents: 'none' as const })}
          >
            {g.taken?.includes(i) && <circle r="0.42" fill="none" stroke="#D9342B" strokeWidth="0.1" />}
            <ellipse rx="0.42" ry="0.38" cy="0.09" fill="#000" opacity="0.35" />
            <circle r="0.38" cy="0.06" fill={c.fill} />
            <circle r="0.38" cy="0.06" fill="#000" opacity="0.45" />
            <circle className="dr-body" r="0.38" fill={c.fill} stroke={c.rim} strokeWidth="0.06" />
            <circle r="0.25" fill="none" stroke={c.inner} strokeWidth="0.04" />
            <ellipse cx="-0.13" cy="-0.19" rx="0.13" ry="0.055" transform="rotate(-38 -0.13 -0.19)" fill="#fff" opacity="0.5" />
            {p.king && <path d="M-0.17 0.09 L-0.17 -0.1 L-0.08 -0.02 L0 -0.14 L0.08 -0.02 L0.17 -0.1 L0.17 0.09 Z" fill="#FFD23F" stroke="#3B2414" strokeWidth="0.03" strokeLinejoin="round" />}
            {can && <circle className="dr-ring" r="0.46" fill="none" stroke="#FFFBF0" strokeWidth="0.06" />}
          </Slide>
        );
      })}

      {targets.map((s) => {
        const [x, y] = at(s.to);
        return (
          <g
            key={`${s.from}-${s.to}`} className="dr-target" role="button" tabIndex={0} aria-label={targetLabel(s)}
            transform={`translate(${x + 0.5} ${y + 0.5})`}
            onClick={() => onSquare?.(s.to)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSquare?.(s.to); } }}
          >
            <circle r={s.over !== undefined ? 0.3 : 0.17} fill={s.over !== undefined ? '#D9342B' : '#FFD23F'} stroke="#FFFBF0" strokeWidth="0.05" />
          </g>
        );
      })}
    </svg>
  );
}

/** Where a square is, in words, for labels. */
export { squareName };
